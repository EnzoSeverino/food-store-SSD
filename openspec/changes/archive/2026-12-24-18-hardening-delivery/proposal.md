# Proposal

## Why

Changes 01–17 delivered all 77 user stories, but the course delivery criteria (`CE-01`..`CE-14` in `docs/Descripcion.txt` plus the delivery checklist in `docs/Integrador.txt`) are not yet verifiable as a whole: the backend suite (784 collected tests, green at last run) has no coverage tooling, so the roadmap's > 60% target is unmeasurable; `alembic downgrade -1` is defined by every migration but never executed anywhere; the README mixes app setup with SDD tooling, documents `Node.js 18+` while `frontend/package.json` engines require `^22.12`, and has no test-run instructions; and there are no screenshots or a delivery checklist. This change closes the roadmap (no new user stories) by making delivery readiness reproducible and machine-checkable.

## What Changes

- Add a backend coverage gate: `pytest-cov` in `backend/requirements.txt`, a `backend/.coveragerc` measuring `app` (omitting code exercised only as commands), and a documented command enforcing the > 60% line-coverage target; close the largest measured gaps with targeted tests until the gate passes.
- Add an automated clean-database verification (`backend/tests/test_migrations.py`) that provisions a throwaway empty database derived from `TEST_DATABASE_URL`, runs `alembic upgrade head`, runs the idempotent seed and asserts the reference data, executes `alembic downgrade -1`, asserts the latest migration's objects are gone, re-runs `upgrade head` and drops the database — turning CE-04 and CE-05 into checks that run with the suite instead of prose.
- Add a commit-hygiene guard test that fails if any `backend/app` module outside `app/core/uow.py` calls `session.commit()` or `session.rollback()` directly; the codebase already satisfies this (all commits live in `app/core/uow.py:81,83,91,96`), and the guard keeps CE-10 true.
- Keep the four critical-flow regression suites green and extend them where the coverage report shows meaningful untested behavior: full auth session lifecycle, order-creation atomicity, FSM invalid transitions with stock restoration, and webhook idempotency.
- Harden the README for clean-machine reproducibility (CE-02): prerequisites aligned with the frontend `engines` field and `.nvmrc` (Node 22+), an app-only setup path separated from the optional SDD/OpenSpec tooling, backend and frontend test-run instructions, Alembic verification commands, and a delivery checklist table mapping every course criterion to its verification command or artifact, with deferred items marked explicitly.
- Add a screenshots table (CE-12): at least 10 distinct screens captured from the running app, committed under `docs/screenshots/` and linked from a README table.
- Document the MercadoPago sandbox manual verification procedure (sandbox credentials, test cards, expected order transition) in the README; the full webhook end-to-end step requires a publicly reachable URL and is explicitly deferred together with deployment.

## Capabilities

### New Capabilities

- `entrega`: delivery readiness verification — the enforced coverage gate, the clean-database migration and seed roundtrip check, the Unit of Work commit-hygiene guard, the critical-flow regression expectations, and the delivery documentation contract (reproducible README setup, screenshots table, delivery checklist, sandbox payment procedure).

### Modified Capabilities

- None. No existing capability's requirements change: the `persistence` and `bootstrap-data` requirements are enforced by the new verification suite, not modified.

## Impact

- **Backend**: new dev dependency `pytest-cov` and `backend/.coveragerc`; new tests `backend/tests/test_migrations.py` (clean-database roundtrip, self-skipping when a throwaway database cannot be provisioned) and `backend/tests/test_commit_hygiene.py`; additional targeted tests wherever measured coverage is below the gate. No production-code changes are expected — only fixes if the coverage report exposes broken or untestable branches.
- **Docs**: README restructure (prerequisites, test instructions, Alembic commands, delivery checklist, sandbox payment procedure); new `docs/screenshots/` assets with at least 10 screens; clarifying comments in `backend/.env.example` about sandbox values.
- **Frontend**: no code changes; `npm test`, `npm run typecheck` and `npm run build` run as verification, and screenshots are captured from the running app.
- **Data/schema**: none — no Alembic revision and no model changes; the migration test operates on a throwaway database it creates and drops.
- **Out of scope**: deployment of backend/frontend with a public URL (bonus item, deferred by decision — the sandbox webhook end-to-end payment is therefore documented but not executed here), the demo video, CI pipelines, test-suite runtime optimization (SAVEPOINT isolation, parallel runners) and Playwright e2e.
