# Tasks

## 1. Backend data model and persistence

- [x] 1.1 Add `Ingrediente` SQLModel in `backend/app/modules/ingredientes/model.py` with `nombre`, required `es_alergeno`, audit timestamps, and `deleted_at`; verify model imports and field constraints match the spec.
- [x] 1.2 Create an Alembic migration for the `ingredientes` table including a partial unique index on `lower(nombre)` for active rows; verify `alembic upgrade head` applies cleanly and the index/columns exist.
- [x] 1.3 Implement `IngredienteRepository` with active-only reads, pagination/filter support (`es_alergeno`), and soft delete; verify repository methods exclude deleted rows by default.

## 2. Backend API and business rules

- [x] 2.1 Implement ingredient schemas/service for trimmed name validation, required allergen flag, case-insensitive active-name conflict checks (create/update), and not-found handling; verify service-level tests or API tests cover duplicate and invalid payload cases.
- [x] 2.2 Implement `/api/v1/ingredientes` router endpoints (list/create/update/delete) protected by `STOCK`/`ADMIN` and register the router in `backend/app/main.py`; verify OpenAPI/routes include the endpoints and auth/role guards behave as specified.
- [x] 2.3 Add backend tests for list pagination/filter, create/update success and conflict, soft-delete exclusion, and 401/403/404 responses; verify the ingredient test suite passes.

## 3. Frontend ingredient management UI

- [x] 3.1 Add shared ingredient API types/client and TanStack Query hooks/mutations in frontend (`shared/api` + feature/page hooks) for list/create/update/delete; verify typecheck/lint for the new modules passes.
- [x] 3.2 Implement the `/gestion/ingredientes` management page with paginated/filtered list, allergen badge, create/edit modal, delete confirmation, and error states using existing UI patterns; verify the page renders and CRUD flows work against mocked API tests.
- [x] 3.3 Wire the ingredientes page into `frontend/src/app/router.tsx` under the existing role-guarded route and keep navigation consistent; verify route/navigation tests (or manual route render test) confirm STOCK/ADMIN access.

## 4. Verification

- [x] 4.1 Run targeted backend/frontend tests for categorias/ingredientes-related modules and fix regressions; verify all selected tests pass.
- [x] 4.2 Run `openspec status --change "07-ingredients-allergens"` and confirm artifacts are complete; verify the change is ready for apply/review.

## Workflow follow-up

- After implementation and review, sync the `ingredientes` delta spec into `openspec/specs/` and archive the change when requested.


