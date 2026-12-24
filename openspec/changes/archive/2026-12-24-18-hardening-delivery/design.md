# Design

## Context

See `proposal.md` for motivation and `specs/entrega/spec.md` for the verification contracts. Current state that shapes this design:

- Backend suite: 71 test files / 784 collected items, green at last run, including all four critical-flow groups the roadmap names (auth session lifecycle in `tests/modules/auth/`, order-creation atomicity in `tests/modules/pedidos/test_pedidos_creation.py`, FSM invalid transitions and stock restoration in `tests/modules/pedidos/test_order_fsm*.py`, webhook idempotency in `tests/modules/pagos/test_pagos_webhook.py` and `test_pagos_idempotency.py`).
- `backend/tests/conftest.py` runs `alembic upgrade head` once per session against `TEST_DATABASE_URL` via subprocess (lines 54–67) and wipes 17 tables with per-test `DELETE` + `ALTER SEQUENCE` (not SAVEPOINT/TRUNCATE). `BCRYPT_ROUNDS=4` and Windows selector event-loop policy are already set there. No coverage tooling exists anywhere: `backend/requirements.txt` has pytest/pytest-asyncio/httpx/greenlet only, and there is no `pyproject.toml`, `.coveragerc` or CI config in the repo.
- Commit hygiene is already clean: the only `session.commit()`/`session.rollback()` calls in `backend/app` are `app/core/uow.py:81,83,91,96` (the `UnitOfWork`); everything else is comments. `persistence` spec already owns the requirement; this change adds an enforcement check.
- Alembic chain is linear, 8 revisions, head `a7b8c9d0e1f2` (`create configuracion table`); every revision defines a non-trivial `downgrade()`, but `downgrade -1` is never executed by any test or documented command. `alembic/env.py` builds its engine from `Settings.DATABASE_URL` (the `alembic.ini` URL is always overridden).
- Seed: `python -m app.db.seed` is idempotent (`ON CONFLICT DO NOTHING`, admin inserted only when the email is absent) and requires `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NOMBRE`; `bootstrap-data` spec owns its requirements.
- README: a single 541-line `README.md`. Setup exists (createdb, `.env`, venv, install, migrate, seed, run) but prerequisites say `Node.js 18+` while `frontend/package.json` engines require `^22.12.0 || ^24.0.0 || >=26.0.0` (`.nvmrc` pins 24); OpenSpec/Claude tooling sits inside the prerequisites; there are no backend test-run instructions, no Alembic downgrade documentation, no screenshots (zero images in the repo), no delivery checklist, no sandbox payment procedure. `.env.example` files are already complete (14 backend vars, 2 frontend vars).
- Frontend: mature vitest suite (111 test files / 608 tests), `npm run build` = `tsc --noEmit && vite build`; no Playwright. No CI, Dockerfile or deployment config exists; deployment is out of scope for this change by decision.

## Goals / Non-Goals

**Goals:**

- Make the roadmap's > 60% backend coverage target measurable with one documented command that fails below the threshold, without slowing everyday `pytest` runs.
- Turn CE-04 (empty-database `upgrade head`), the `downgrade -1` roundtrip and CE-05 (seed on a clean base) into one automated, repeatable check.
- Turn the "no direct `session.commit()`" review into an automated guard so CE-10 cannot regress silently.
- Make the README sufficient for an evaluator on a clean machine: correct prerequisites, an app-only path, test/migration instructions, screenshots table, delivery checklist and a sandbox payment procedure.

**Non-Goals:**

- Deployment, Docker, CI pipelines, tunnels — deferred by decision (bonus item).
- Test-suite runtime optimization (SAVEPOINT-based isolation, pytest-xdist): a separate concern from verification correctness; the DELETE-based cleanup stays as is.
- Measuring coverage of subprocess-executed code (Alembic revisions, seed when run as a module): verified behaviorally by the dedicated clean-database test instead of instrumented.
- Frontend e2e (Playwright), the demo video, and any domain behavior change. No Alembic revision, no model changes.

## Decisions

### 1. Coverage tooling: pytest-cov with `.coveragerc`, gate as a documented command

- Add `pytest-cov` to `backend/requirements.txt` (dev block, alongside pytest).
- Add `backend/.coveragerc`: `[run] source = app` with `omit = app/server.py, app/db/seed.py`; `[report] show_missing = true`. Line coverage is the measure (pytest-cov's default report basis).
- The delivery check is a command documented in the README Testing section and the delivery checklist: `pytest --cov --cov-report=term-missing --cov-fail-under=61` from `backend/`.
- Threshold is 61, not 60: `coverage`'s `fail_under` passes at exactly the configured value, so 61 guarantees the measured total is strictly greater than the roadmap's `> 60%`.
- Omissions are entry points executed as commands, not importable application logic: `app/server.py` (`uvicorn.run` blocks when called) and `app/db/seed.py` (executed as `python -m app.db.seed`; its behavior is asserted by the clean-database test). Alembic revisions live under `backend/alembic/`, outside `source = app`, so they are excluded automatically.
- Rationale / alternatives: putting `--cov --cov-fail-under` into `pytest.ini` addopts was rejected because every subset run (`pytest -k ...`, single-module debugging) would then fail the gate spuriously and pay coverage overhead; a CI gate was rejected because the repo has no CI and the course evaluator runs commands locally. Coverage of subprocesses (COVERAGE_PROCESS_START + parallel combine) was rejected as complexity without value here.

### 2. Clean-database verification: one throwaway-database test, subprocess parity

- New `backend/tests/test_migrations.py` with a single test function `test_clean_database_upgrade_seed_downgrade_roundtrip`, so the whole sequence is one atomic scenario and no inter-test ordering is implied.
- Fixture derives two URLs from `TEST_DATABASE_URL`: a maintenance URL (database name replaced with `postgres`) and a throwaway URL (name `foodstore_migration_check`). Using an async engine with `AUTOCOMMIT` isolation it runs `DROP DATABASE IF EXISTS ... WITH (FORCE)` then `CREATE DATABASE`.
- The test then runs, via `subprocess` with an env override `DATABASE_URL=<throwaway URL>` (the same pattern `conftest.apply_migrations` already uses):
  1. `alembic upgrade head` → assert the 17 expected table names exist in `information_schema.tables` (the same set `conftest` cleans).
  2. `python -m app.db.seed` (with `ADMIN_*` env vars set for the throwaway admin) → assert 4 roles, 6 order states, 3 payment methods and the admin user with `ADMIN` exist.
  3. `python -m app.db.seed` again → assert the same counts (idempotency on the clean base).
  4. `alembic downgrade -1` → assert `configuracion` is gone while the other 16 tables remain.
  5. `alembic upgrade head` → assert the 17 tables exist again.
  6. `finally`: `DROP DATABASE ... WITH (FORCE)` so the throwaway database is dropped on pass and failure alike.
- Privilege guard: if connecting to the maintenance database or `CREATE DATABASE` raises (no `CREATEDB` privilege, no local PostgreSQL), the test calls `pytest.skip` with an explicit reason; the README documents the equivalent manual commands so the criterion stays verifiable without the privilege.
- Rationale / alternatives: manual README-only verification was rejected (not repeatable, easy to forget); running the whole suite against a per-session throwaway database was rejected (couples every test to DB lifecycle and doubles migration runs); driving Alembic through its Python API in-process was rejected (subprocess is exactly how migrations run in reality, including `env.py` engine wiring, and `conftest` already proves the subprocess pattern on Windows).

### 3. Commit-hygiene guard: static scan as a test

- New `backend/tests/test_commit_hygiene.py`: walk every `*.py` under `backend/app` except `app/core/uow.py`, and fail listing `file:line` for every non-comment line matching `\.(commit|rollback)\s*\(`. Comment lines (stripped line starts with `#`) are ignored so documentation mentions don't trip it.
- The same test also asserts `app/core/uow.py` itself still contains at least one `commit(` call, so deleting the UnitOfWork's commit logic cannot make the guard pass vacuously.
- Rationale / alternatives: relying on code review only was rejected (CE-10 asks for a verifiable check; reviews don't repeat); a linter/AST plugin was rejected (overkill for one pattern, and the regex over source lines is transparent to read).

### 4. Coverage remediation: measure first, close meaningful gaps

- After tooling lands, run the gate command and read `term-missing`; the tasks then add behavior tests for the least-covered application files until the gate passes — asserting observable behavior (error branches, service edge cases, gateway failure paths against the existing fake/mock patterns), not chasing lines with vacuous tests.
- Plausible thin areas to inspect first (from the survey, not yet measured): error-handler and middleware branches in `app/shared/` and `app/main.py`, `app/core/database.py`, real-MercadoPago call paths in `app/modules/pagos/gateway.py` beyond the fakes, and repository branches not exercised by module tests.
- Rationale: the suite is already broad (784 items across every module), so the gap is expected to be bounded; the measurement task decides the real work, so no speculative test list is planned.

### 5. README restructure: app-first, tooling last, evidence sections

- Keep the existing endpoint/route documentation; reorganize the setup part:
  - Prerequisites corrected to match the code: Node `22.12+` (`.nvmrc` pins 24), Python and PostgreSQL as already required by the backend; OpenSpec CLI / agent tooling moves to a clearly optional "Development workflow (SDD)" section at the end.
  - A linear app-only path: clone → backend (createdb, `.env`, venv, install, `alembic upgrade head`, `python -m app.db.seed`, `python -m app.server`) → frontend (`.env`, `npm install`, `npm run dev`).
  - New "Testing" section: `createdb foodstore_test`, `TEST_DATABASE_URL`, `pytest`; the coverage gate command; frontend `npm test` / `npm run typecheck` / `npm run build`; note that the migration roundtrip test runs as part of the suite and how to run the Alembic commands manually (`upgrade head` / `downgrade -1` / `upgrade head`).
  - New "Screenshots" section: a table (route, screen description, image link) with at least 10 rows; images committed under `docs/screenshots/`.
  - New "Delivery checklist" section: one row per course criterion (the `CE-01..CE-14` list from `docs/Descripcion.txt` plus the delivery-checklist items from `docs/Integrador.txt` — repo, video, screenshots, public repo verification), each with status and how to verify (command, artifact or procedure); deployment and the demo video are marked deferred/manual.
  - New "Sandbox payment verification" section: the manual procedure — configure `TEST-` sandbox credentials, use the test cards documented in `docs/Descripcion.txt`/MercadoPago's sandbox docs, create and pay an order, expect `PENDIENTE → CONFIRMADO`; state that the webhook end-to-end step requires a publicly reachable backend URL and is deferred with deployment.
- Minor: annotate `backend/.env.example` `MP_*` entries with sandbox guidance (values starting with `TEST-`, `MP_NOTIFICATION_URL` must be publicly reachable for webhook delivery).
- Rationale / alternatives: a separate `docs/SETUP.md` was rejected (CE-02 demands the README alone be sufficient); rewriting the whole README was rejected (the endpoint documentation is accurate and heavily linked from specs).

### 6. Screenshots: capture from the running app, commit under `docs/screenshots/`

- During apply, run backend + frontend locally with seeded/demo data and capture the screens listed in the screenshots task (login, register, catalog, product detail, cart, checkout steps, order confirmation, my orders, order detail, plus admin/management screens: users, metrics, configuration, order management, stock), choosing at least 10 and storing them as `docs/screenshots/<nn>-<name>.png`.
- The README table links each image with its route and a one-line description; verification is that every link resolves and at least 10 distinct routes are covered.
- Rationale / alternatives: an external gallery/wiki was rejected (delivery evidence must live in the repository); automated Playwright screenshots were rejected (out of scope, no e2e setup).

## Risks / Trade-offs

- [Measured coverage may land at or below 60%] → the remediation loop is an explicit task backed by the `term-missing` report; the gate stays at 61 so the recorded number is honest, and the existing suite's breadth bounds the work.
- [Throwaway-database test needs `CREATEDB` privilege] → explicit `pytest.skip` with reason when provisioning fails, plus documented manual commands in the README; the check degrades gracefully instead of failing the suite for evaluators without privileges.
- [Subprocess-heavy roundtrip adds suite runtime] → it is one test (five subprocess calls) executed once per session, negligible next to the DELETE-based cleanup the suite already pays per test.
- [Hygiene guard false positives (comments, docstrings)] → the regex requires `.commit(`/`.rollback(` with parentheses, and comment lines are skipped; the current codebase produces zero violations, so any hit is a real change to review.
- [Coverage gate not enforced on every run] → intentional trade-off: everyday runs stay fast; the gate is wired into the delivery checklist and the final verification task so it is executed for delivery.
- [Screenshots age as the UI evolves] → accepted for a delivery snapshot; the table records route + purpose so stale images are detectable, and the change is the final roadmap entry.
- [Windows subprocess/env quirks in the migration test] → reuses the exact patterns `conftest.apply_migrations` already proves on Windows (subprocess + env override + selector loop).

## Migration Plan

- No schema migration: no Alembic revision, no model changes, no production-code changes expected.
- Deploy order: add `pytest-cov` + `.coveragerc`, add the two new test files, then remediate coverage, then README/`.env.example`/screenshots. Every step is additive; the suite must stay green after each.
- Rollback: revert the commits; the throwaway database is dropped by the test itself, and no repository data or configuration is touched.

## Open Questions

- The actual coverage number before remediation — resolved by the measurement task; it changes effort, not approach.
- The final screenshot selection (≥ 10 of the candidate screens) — an apply-time choice that does not affect specs or tasks.
