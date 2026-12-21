# Tasks

## 1. Backend data model and migration

- [x] 1.1 Add `DireccionEntrega` SQLModel in `backend/app/modules/direcciones/model.py` (fields: `id`, `usuario_id` FK to `usuarios.id` with cascade, `calle`, `numero`, `piso_departamento` nullable, `ciudad`, `codigo_postal`, `es_principal` default false, timestamps) and export/register it from `backend/app/db/base.py`; verify the model imports cleanly and SQLModel metadata includes the `direcciones` table.
- [x] 1.2 Create an Alembic migration after `c3d4e5f6a7b8` that creates the `direcciones` table, indexes `usuario_id`, and adds a partial unique index enforcing one `es_principal=true` row per `usuario_id`; verify `alembic upgrade head` applies and `alembic downgrade -1` rolls back on a clean database.

## 2. Backend address service and ownership rules

- [x] 2.1 Add direcciones schemas (`backend/app/modules/direcciones/schemas.py`) and repository/service (`repository.py`, `service.py`) implementing list/create/update/delete/set-principal scoped by authenticated `usuario_id`, with first-address-default, single-default switch in one transaction, and deterministic default reassignment on delete; verify service/repository unit tests cover create-first-default, create-additional-non-default, and non-owned lookup returns not-found.
- [x] 2.2 Add validation and error handling for address payloads (required trimmed fields, optional `piso_departamento`, extra fields forbidden) and map integrity/conflict cases safely; verify tests cover invalid payload 400 field errors and that client-supplied user identifiers are not accepted/used.

## 3. Backend API endpoints and wiring

- [x] 3.1 Add `backend/app/modules/direcciones/router.py` with authenticated endpoints `GET/POST /direcciones`, `PUT /direcciones/{direccion_id}`, `DELETE /direcciones/{direccion_id}`, and `PATCH /direcciones/{direccion_id}/principal`; wire the router in `backend/app/main.py` and the repository in `backend/app/core/uow.py`; verify the OpenAPI/docs surface shows the new `/api/v1/direcciones` routes.
- [x] 3.2 Add API tests for the direcciones endpoints covering list-own-only, create, update, delete, set-principal idempotency, ownership 404 for foreign ids, unauthenticated 401, and default reassignment when deleting the principal address; verify the direcciones test suite passes.

## 4. Frontend addresses data layer and page

- [x] 4.1 Add typed addresses API functions/types in `frontend/src/shared/api/` (and export via `shared/api/index.ts`) plus `frontend/src/features/addresses/` TanStack Query hooks/mutations (query key `['direcciones','me']`, invalidate on mutations); verify TypeScript types align with the backend response/request shapes.
- [x] 4.2 Add the "Mis direcciones" page/feature UI (list with default indicator, empty state, create/edit form, delete action, set-default action, loading/success/error/validation feedback) and wire route `/direcciones` under authenticated-only routing in `frontend/src/app/router.tsx` (keeping the existing nav item discoverable); verify the page renders the owned-address states and mutation flows with frontend tests.

## 5. Integration verification

- [x] 5.1 Run the backend test suite for auth/users/direcciones-related modules and the frontend tests/build for the addresses feature; verify both pass with no regressions to existing profile/auth route behavior.
- [x] 5.2 Confirm the change artifacts match implementation scope (spec scenarios covered by tests, no out-of-scope order snapshot work) and verify `openspec status --change "09-delivery-addresses"` reports all required artifacts done.

## Workflow follow-up

- Review the proposal/spec/design/tasks with the team before implementation.
- When ready, run `/opsx:apply 09-delivery-addresses` to implement the tasks in a fresh implementation turn.
- After implementation and verification, archive the change with `/opsx:archive 09-delivery-addresses`.





