# Tasks

## 1. Backend admin schemas, repository and listing endpoint

- [x] 1.1 Create `backend/app/modules/admin/schemas.py` with `RolCodigo`, `UsuarioAdminRead`, `UsuarioAdminListResponse`, `ActualizarUsuarioAdminRequest` (sanitized `nombre`/`apellido`, lowercase `EmailStr`, 1–4 de-duplicated roles) and `CambiarEstadoUsuarioRequest` (`StrictBool`). Verify with `backend/tests/modules/admin/test_admin_schemas.py` covering valid/invalid payloads, unknown-field rejection, role validation/de-duplication, email normalization and strict boolean parsing; run `pytest backend/tests/modules/admin/test_admin_schemas.py`.
- [x] 1.2 Add `AdminUsuarioRepository` in `backend/app/modules/admin/repository.py` with paginated search/filter excluding soft-deleted users, deterministic newest-first order, batch role loading, `roles_de_usuario`, `reemplazar_roles` (diff preserving unchanged assignments and setting `asignado_por_id` for new ones) and `get_active_admin_ids_for_update`; register it in `backend/app/core/uow.py`. Verify with `backend/tests/modules/admin/test_admin_repository.py` covering pagination/total, name/email search, role filter without duplicates, active included/deleted excluded, role diff attribution and lock query.
- [x] 1.3 Add `backend/app/modules/admin/router.py` with `GET /api/v1/admin/usuarios` guarded by `require_role(["ADMIN"])`, implement `listar_usuarios` in `backend/app/modules/admin/service.py`, and mount the router under `/api/v1` in `backend/app/main.py`. Verify with `backend/tests/modules/admin/test_admin_users_listing.py` covering paginated response fields, search/role filter, invalid `rol`/`limit` `400`, `401` without token, `403` for `CLIENT`/`STOCK`/`PEDIDOS`, `200` for `ADMIN`, and the registered OpenAPI path.

## 2. Backend user edit, state changes and last-admin protection

- [x] 2.1 Implement `actualizar_usuario` and `PUT /api/v1/admin/usuarios/{id}` guarded by `ADMIN`: load non-deleted user (`404`), enforce case-insensitive email uniqueness including soft-deleted rows (`409`), reject invalid/empty roles and unknown fields (`400`), apply the role diff with `asignado_por_id`, and revoke all active refresh tokens in the same `UnitOfWork`. Verify with `backend/tests/modules/admin/test_admin_users_edit.py` covering success, email lowercase normalization, duplicate email `409` without partial changes, invalid payloads, `404`, role-assignment preservation, revoked refresh token returning `401`, and a new login token carrying the updated roles.
- [x] 2.2 Implement the last-active-administrator guard using the active-admin row lock, apply it to `PUT` role removal and deactivation, and add `cambiar_estado` with `PATCH /api/v1/admin/usuarios/{id}/estado` (required boolean `activo`, token revocation on deactivation, reactivation without restoring old tokens, `404`, `400`). Verify with `backend/tests/modules/admin/test_admin_users_guards.py` and `test_admin_users_status.py` covering last-active-admin `409` leaving roles/state/tokens unchanged, allowed operations with another active admin, inactive admins not counting, serialized concurrent changes, deactivation/revocation, reactivation/login, invalid body and preserved historical orders. Confirm no Alembic revision was added.
- [x] 2.3 Document the admin users endpoints (`GET`/`PUT`/`PATCH /api/v1/admin/usuarios`) and rules (role editing, token revocation, last-admin protection, account deactivation) in `README.md`; verify the documented routes, payloads and status codes match the OpenAPI schema and tests.

## 3. Backend login rejection for deactivated accounts

- [x] 3.1 Update `authenticate_user` in `backend/app/modules/auth/service.py` to raise `ForbiddenError("Cuenta desactivada")` after successful password verification when `usuario.activo` is false, keeping wrong-password attempts as the shared `401`. Verify with tests in `backend/tests/modules/auth/` covering correct credentials on a disabled account → `403` problem envelope with no tokens, wrong password on a disabled account → unchanged `401` detail, and unchanged active-account login; update the auth documentation in `README.md`.

## 4. Frontend admin users API, feature and page

- [x] 4.1 Create `frontend/src/shared/api/usuarios-admin.ts` with `AdminUser`, `AdminUserListParams`, `AdminUserListResponse`, `UpdateAdminUserPayload`, `getAdminUsers`, `updateAdminUser` and `setAdminUserStatus`; re-export from `frontend/src/shared/api/index.ts`. Verify with `frontend/src/shared/api/usuarios-admin.test.ts` for request paths, params and payloads and `npm run typecheck`.
- [x] 4.2 Create `frontend/src/features/users-admin/` with query keys/hooks (`useAdminUsers`, `useUpdateAdminUser`, `useSetAdminUserStatus` with list invalidation and current-user `me()` refresh), admin error mapping (`400` field normalization, `409` messages), date formatter, `RoleBadges`, `UserStatusBadge` and `UserEditForm`. Verify with Vitest tests for hooks (mocked API, cache invalidation, self-session update), error mapping, and form validation/submission/error preservation.
- [x] 4.3 Create `frontend/src/pages/admin-usuarios/ui/AdminUsuariosPage.tsx` with debounced name/email search, role filter, pagination, user table (name, email, role badges, registration date, active/inactive state), loading/error/empty states, edit modal and state-change confirmation modal wired to the hooks. Verify with `AdminUsuariosPage.test.tsx` covering table rendering, search/filter/reset pagination, pagination, loading/error/empty states, successful edit, activation/deactivation and `400`/`409` error display; run the page test suite.

## 5. Frontend routing and deactivated-login message

- [x] 5.1 Wire `/admin/usuarios` in `frontend/src/app/router.tsx` to render `AdminUsuariosPage` instead of the placeholder, and update the `/admin/usuarios` row in `README.md` routes table. Verify with `frontend/src/app/router.test.tsx` asserting `ADMIN` sees the users page without placeholder text and `CLIENT`/`STOCK`/`PEDIDOS` see the 403 page; run router tests.
- [x] 5.2 Add a `403` branch in `frontend/src/features/auth/model/errors.ts` mapping to the deactivated-account message (distinct from invalid credentials). Verify with `frontend/src/features/auth/model/errors.test.ts` and `LoginForm.test.tsx` that `403` renders the deactivated message, `401` still renders invalid credentials, and no session is stored on `403`; run frontend auth tests.

## 6. Integration verification

- [x] 6.1 Run the full backend suite with `TEST_DATABASE_URL`, confirm existing auth/users/pedidos/pagos tests and new admin tests pass, and confirm `alembic heads` is unchanged with no new migration. Verify command output.
- [x] 6.2 Run frontend `npm test`, `npm run typecheck` and `npm run build`; confirm all suites pass with no cross-feature import violations. Verify command output.
- [x] 6.3 Run `openspec validate 15-users-admin --strict` and review `git diff --stat` to confirm changes are limited to this change's planning/implementation scope. Verify no validation errors or warnings.

## Workflow follow-up

- Archive the change after review and apply are complete; sync `usuarios-admin` and the `auth` delta into `openspec/specs/` via the archive workflow.
- Perform a manual smoke check in the running app: deactivated login shows the deactivated-account message, and an `ADMIN` can list/search/filter users, edit roles/data, and activate/deactivate accounts with last-admin conflicts shown.
