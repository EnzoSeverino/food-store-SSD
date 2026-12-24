# Tasks

## 1. Delivery verification tests

- [x] 1.1 Create `backend/tests/test_commit_hygiene.py` scanning every `*.py` under `backend/app` except `app/core/uow.py` for non-comment lines matching `\.(commit|rollback)\s*\(` (failing with the offending `file:line` list) and asserting `app/core/uow.py` still contains a `commit(` call; verify by running `pytest tests/test_commit_hygiene.py` (passes on the clean codebase), then temporarily injecting a direct `session.commit()` line into a service, confirming the test fails naming it, and removing the injection.
- [x] 1.2 Create `backend/tests/test_migrations.py` with `test_clean_database_upgrade_seed_downgrade_roundtrip`: derive the maintenance URL and the throwaway URL `foodstore_migration_check` from `TEST_DATABASE_URL`, drop/create that database with AUTOCOMMIT (skipping with an explicit reason when provisioning fails), then via subprocess with `DATABASE_URL` overridden — run `alembic upgrade head` and assert the 17 expected tables exist (the same set `conftest` cleans), run `python -m app.db.seed` twice with `ADMIN_*` env vars asserting 4 roles, 6 order states, 3 payment methods and the admin user with unchanged counts on the second run, run `alembic downgrade -1` asserting `configuracion` is gone while the other 16 tables remain, run `alembic upgrade head` asserting all 17 tables again, and drop the throwaway database in a `finally`; verify with `pytest tests/test_migrations.py -v` green and confirm `foodstore_migration_check` no longer exists afterwards.

## 2. Coverage tooling, remediation and testing docs

- [x] 2.1 Add `pytest-cov` to `backend/requirements.txt` and create `backend/.coveragerc` (`[run] source = app`, `omit = app/server.py, app/db/seed.py`, `[report] show_missing = true`); verify `pip install -r requirements.txt` succeeds and `pytest --cov --cov-report=term-missing` reports total line coverage for `app` with the two omissions applied.
- [x] 2.2 Close measured coverage gaps: run the term-missing report, add behavior tests for the least-covered application files and branches (error handlers, service edge cases, gateway failure paths — no vacuous line-chasing) until `pytest --cov --cov-report=term-missing --cov-fail-under=61` exits 0 with a total strictly above 60%; verify by running the gate command and recording the final total.
- [x] 2.3 Add the README "Testing" section: backend test prerequisites (`createdb foodstore_test`, `TEST_DATABASE_URL`), `pytest`, the coverage gate command, a note that the clean-database roundtrip runs as part of the suite plus the manual `alembic upgrade head` / `downgrade -1` / `upgrade head` commands, and frontend `npm test` / `npm run typecheck` / `npm run build`; verify each documented command runs exactly as written.

## 3. README delivery documentation

- [x] 3.1 Fix and restructure README prerequisites and setup: correct Node to `22.12+` (matching `frontend/package.json` engines and `.nvmrc`), confirm the Python and PostgreSQL lines against `backend/requirements.txt`, move OpenSpec CLI / agent tooling into a clearly optional "Development workflow (SDD)" section, and keep the app-only setup path linear (backend → frontend → run); verify by cross-checking prerequisites against `package.json`, `.nvmrc` and `requirements.txt`, and confirming the app-only path sections contain no SDD-tooling references.
- [x] 3.2 Add the README "Delivery checklist" section: one table row per course criterion (`CE-01`..`CE-14` from `docs/Descripcion.txt` plus the delivery-checklist items from `docs/Integrador.txt` — repository, video, screenshots, public-repo verification) with a status and the command, artifact or procedure that verifies it, marking deployment and the demo video as deferred/manual; verify every criterion in both source documents has a row and deferred rows are explicit.
- [x] 3.3 Add the README "Sandbox payment verification" section: configuring `TEST-` sandbox credentials, the test cards documented in `docs/Descripcion.txt` / MercadoPago sandbox docs, creating and paying an order, the expected `PENDIENTE → CONFIRMADO` transition, and an explicit note that the webhook end-to-end step requires a publicly reachable backend URL and is deferred with deployment; verify the referenced endpoints, pages and env vars match the change-14 implementation.
- [x] 3.4 Annotate the `MP_*` entries in `backend/.env.example` (sandbox values start with `TEST-`; `MP_NOTIFICATION_URL` must be publicly reachable for webhook delivery) without renaming or removing variables; verify the file still lists exactly the 14 variables read by `backend/app/core/config.py`.

## 4. Screenshots

- [x] 4.1 Run backend and frontend locally with seeded data and capture at least 10 distinct screens (login, register, catalog, product detail, cart, checkout steps, order confirmation, my orders, order detail, and admin/management screens such as users, metrics, configuration, order management, stock) into `docs/screenshots/<nn>-<name>.png`; verify at least 10 PNGs covering distinct routes are committed.
- [x] 4.2 Add the README "Screenshots" table (route, one-line description, image link) referencing the captured files; verify the table lists at least 10 rows and every link resolves to a committed image file.

## 5. Final integration verification

- [x] 5.1 Run the full delivery verification: backend `pytest` (including the migration and hygiene tests) green, coverage gate `pytest --cov --cov-report=term-missing --cov-fail-under=61` exits 0 with the measured total recorded in the delivery checklist row, frontend `npm test`, `npm run typecheck` and `npm run build` succeed, `openspec validate 18-hardening-delivery --strict` is valid, and `git diff --stat` is reviewed for out-of-scope changes (no production code touched unless a coverage test exposed a real defect).

## Workflow follow-up

- Archive the change after review and apply are complete; sync the `entrega` spec into `openspec/specs/` via the archive workflow.
- Manual (deferred with deployment): run the README sandbox payment procedure end to end once a publicly reachable backend URL exists, and record the result in the delivery checklist.
