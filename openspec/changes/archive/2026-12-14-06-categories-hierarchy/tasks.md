# Tasks

## 1. Backend data model and persistence wiring

- [x] 1.1 Add `Categoria` model in `backend/app/modules/categorias/model.py` (id, nombre, padre_id self-FK, timestamps/`deleted_at`, non-self-parent CHECK) and export/register it so Alembic metadata sees it; verify model imports cleanly.
- [x] 1.2 Create a reversible Alembic migration for `categorias` with FK/indexes and a same-level name-uniqueness constraint (including root siblings), and verify `alembic upgrade head` applies on a clean DB and `alembic downgrade -1`/re-upgrade succeeds.
- [x] 1.3 Wire `categorias` into `UnitOfWork`/model exports following existing patterns; verify the repository can be constructed in a UoW session.

## 2. Category domain/service logic

- [x] 2.1 Implement category repository/service operations for create/update/soft-delete and a tree read that builds a nested structure from a PostgreSQL recursive CTE excluding soft-deleted rows; verify with tests covering root+child tree output and deleted-node exclusion.
- [x] 2.2 Enforce integrity rules in the service: same-level duplicate name rejection, missing/invalid parent rejection, self-parent rejection, and cycle rejection on move; verify with tests for each rejection case and the happy-path updates.
- [x] 2.3 Enforce delete safeguards: block soft delete when active child categories exist and when active associated products exist (isolate the product-association check so change `08` can wire its pivot query); verify with tests that blocked deletes return conflict and valid delete soft-marks the row.

## 3. API endpoints and authorization

- [x] 3.1 Add schemas and router for `/api/v1/categorias` (`GET` public tree; `POST`/`PUT`/`DELETE` protected) and mount it in `backend/app/main.py`; verify OpenAPI shows the routes under `/api/v1`.
- [x] 3.2 Apply `require_role(["STOCK","ADMIN"])` to mutating routes and map domain errors to existing RFC 7807 responses (validation/conflict/not-found/401/403); verify with API tests for public GET, unauthorized/forbidden mutation, validation errors, and conflict cases.

## 4. Frontend management UI and selector

- [x] 4.1 Add categories API/types and a `/gestion/categorias` management page (tree view + create/edit/delete flows) wired into the router in place of the placeholder, respecting existing shell/guards; verify navigation to `/gestion/categorias` renders the management UI for `STOCK/ADMIN`.
- [x] 4.2 Implement a reusable hierarchical category selector component (indented/tree options from the category tree) for reuse by product forms (change `08`); verify it renders nested options and reports the selected category id.
- [x] 4.3 Add frontend tests for the management page flows and selector behavior; verify `npm run test` (frontend) passes for the new tests.

## 5. Integration verification

- [x] 5.1 Run backend category test suite (e.g., `pytest tests/modules/categorias -q`) and confirm all category scenarios pass.
- [x] 5.2 Run frontend tests/build relevant to touched areas (`npm run test`, `npm run build`) and confirm no regressions in routing/guards for `/gestion/categorias`.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
- Verify the archived result and confirm main specs sync if/when the change is archived.
