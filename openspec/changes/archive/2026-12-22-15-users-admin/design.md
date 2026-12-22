# Design

## Context

See `proposal.md` for motivation and `specs/usuarios-admin/spec.md` / `specs/auth/spec.md` for the observable contracts. Current state relevant to this change:

- `backend/app/modules/usuarios/model.py` already has `Usuario` (`id BIGINT`, `nombre`, `apellido`, `email` unique + lowercase check, `password_hash`, `activo BOOLEAN default true`, `deleted_at`, timestamps), `Rol` (`codigo` PK) and `UsuarioRol` (composite PK `(usuario_id, rol_codigo)`, nullable `asignado_por_id` FK `ON DELETE SET NULL`). The migration `2d35ff30917f_create_identity_tables.py` creates all of them, so no Alembic migration is required.
- `backend/app/modules/auth/service.py` exposes `find_user_by_email(..., incluir_eliminados=...)`, `get_user_roles`, `authenticate_user` (password check only, no `activo` check) and `build_user_response`. `backend/app/modules/refreshtokens/service.py` already provides `revoke_all_active(uow, usuario_id=..., now=...)`, which updates all non-revoked refresh tokens inside the caller's `UnitOfWork`.
- `backend/app/shared/dependencies.py` resolves `get_current_user` and `roles` from the database on every request, and `require_role([...])` returns `401`/`403`. Consequently, role changes take effect for authorization on the next request even before a new token is issued, while `GET /auth/me` also returns database roles.
- `backend/app/modules/admin/` exists only as an empty package. `backend/app/main.py` mounts routers under `/api/v1`; `AppError` subclasses render as RFC 7807, and FastAPI validation errors as `400` with `errors`.
- Frontend: `shared/config/navigation.ts` already declares `/admin/usuarios` with roles `['ADMIN']`; `app/router.tsx` currently falls back to `PlaceholderPage` for that path inside the shared `RequireRole` group. `shared/api/users.ts` is the own-profile client. `shared/api/client.ts` + `error-messages.ts` + `error-toast.ts` implement the shared error mapping/toast policy; `features/auth/model/errors.ts` maps auth errors to form messages and currently falls back to `error.detail` for `403`. Tests use `tests/conftest.py` truncation, `tests/modules/users/conftest.py`-style ASGI clients, and Vitest + Testing Library + mocked `@/shared/api`.

## Goals / Non-Goals

**Goals:**
- Admin-only user administration API with pagination, search, role filter, validated data/role editing, activation/deactivation and last-active-administrator protection.
- Reuse the existing identity schema, `UnitOfWork`, refresh-token revocation and RFC 7807 errors without a migration.
- Block login for deactivated accounts with `403` while preserving indistinguishable `401` for bad credentials.
- Replace the `/admin/usuarios` placeholder with a functional, tested admin UI.

**Non-Goals:**
- User creation from the admin panel, password resets/impersonation, physical deletion or a new soft-delete flow.
- Changes to registration, profile editing, RBAC middleware, navigation or token rotation logic.
- Metrics/dashboard or system configuration pages (`16`, `17`).
- Auditing role changes beyond the existing `usuario_roles.asignado_por_id` column.

## Decisions

### 1. Backend module and endpoint contracts

- Add `backend/app/modules/admin/` files: `schemas.py`, `repository.py`, `service.py`, `router.py`.
- Router prefix `/admin`, tags `["admin"]`, mounted in `main.py` under `/api/v1` (`include_router(admin_router)`):
  - `GET /api/v1/admin/usuarios` guarded with `require_role(["ADMIN"])`, returning `UsuarioAdminListResponse`.
  - `PUT /api/v1/admin/usuarios/{usuario_id}` guarded with `require_role(["ADMIN"])`, returning `UsuarioAdminRead`.
  - `PATCH /api/v1/admin/usuarios/{usuario_id}/estado` guarded with `require_role(["ADMIN"])`, returning `UsuarioAdminRead`.
- Schemas in `schemas.py`:
  - `RolCodigo = Literal["ADMIN", "STOCK", "PEDIDOS", "CLIENT"]`.
  - `UsuarioAdminRead`: `id`, `nombre`, `apellido`, `email`, `roles: list[RolCodigo]`, `activo: bool`, `created_at`.
  - `UsuarioAdminListResponse`: `items: list[UsuarioAdminRead]`, `total`, `skip`, `limit`.
  - `ActualizarUsuarioAdminRequest(BaseSchema)`: `nombre`/`apellido` (sanitized, `min_length=2`, `max_length=80`), `email: EmailStr` with lowercase `field_validator("email", mode="after")`, `roles: list[RolCodigo]` with `min_length=1, max_length=4`; `BaseSchema` (`extra="forbid"`) rejects unknown fields such as `activo`/`password_hash`. A `field_validator("roles", mode="after")` de-duplicates while preserving first occurrence (sorted deterministically when building responses).
  - `CambiarEstadoUsuarioRequest(BaseSchema)`: `activo: StrictBool` so strings/numbers are rejected as `400`.
  - Query params for listing: `skip: int = Query(0, ge=0)`, `limit: int = Query(20, ge=1, le=100)`, `busqueda: str | None = Query(default=None, max_length=100)`, `rol: RolCodigo | None = Query(default=None)`.
- Rationale: all admin user routes live in one cohesive module with an explicit `/admin` prefix matching the HTTP contract and the existing frontend navigation. Alternative: extend `modules/users` (own-profile module) — rejected because ownership, response shape and access rules differ.

### 2. Admin user repository and listing queries

- Add `AdminUsuarioRepository` in `admin/repository.py` (registered as `self.admin_usuarios` in `UnitOfWork` or instantiated per request with `uow.session`; prefer adding to `UnitOfWork` so tests and services share it).
- `listar(*, skip, limit, busqueda=None, rol=None) -> tuple[list[Usuario], dict[int, list[str]], int]`:
  - Base filter: `Usuario.deleted_at IS NULL`.
  - `rol` filter: `Usuario.id.in_(select(UsuarioRol.usuario_id).where(UsuarioRol.rol_codigo == rol))` (avoids duplicate rows a join would create).
  - `busqueda`: OR of `Usuario.nombre.ilike(f"%{value}%")`, `Usuario.apellido.ilike(...)`, `Usuario.email.ilike(...)` (parameterized).
  - Count query with the same filters; page query orders by `Usuario.created_at DESC, Usuario.id DESC` with `offset(skip).limit(limit)`.
  - Roles for the returned user ids in one query (`select(UsuarioRol.usuario_id, UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id.in_(ids))`), grouped and sorted in Python to avoid N+1.
- `get_active_admin_ids_for_update() -> list[int]`: selects `Usuario.id` joined to `UsuarioRol` where `rol_codigo == "ADMIN"`, `activo IS TRUE`, `deleted_at IS NULL`, ordered by `Usuario.id`, using `with_for_update(of=Usuario)` to serialize concurrent administrative changes.
- `roles_de_usuario(usuario_id) -> list[str]` and `reemplazar_roles(usuario_id, deseados, actor_id)`:
  - Load existing `UsuarioRol` rows; remove rows whose `rol_codigo` is not in `deseados`; insert only missing roles with `asignado_por_id = actor_id`; leave existing assignments untouched to preserve their original audit value and avoid PK conflicts.
- Deactivated users (`activo=false`) are included in listings; soft-deleted (`deleted_at`) are excluded. Response serialization maps `Usuario` + roles into `UsuarioAdminRead`.

### 3. Editing users and revoking sessions (`PUT /admin/usuarios/{id}`)

- `actualizar_usuario(uow, *, usuario_id, actor, data)` in `admin/service.py`:
  1. Load target with `uow.usuarios.get_by_id(usuario_id)` (soft-deleted returns `None` → `NotFoundError("User not found.")`, `404`).
  2. Check email uniqueness with `find_user_by_email(uow, data.email, incluir_eliminados=True)`; if found with a different id → `ConflictError("Email already registered")` (`409`).
  3. Read current roles; compute desired de-duplicated roles.
  4. If the edit removes `ADMIN` from an active administrator, run the last-admin guard (Decision 4) before writing.
  5. Update user fields (`uow.usuarios.update`, catching `IntegrityError` as `409`, same pattern as `users/service.py`).
  6. Apply role diff (`reemplazar_roles(..., actor_id=actor.id)`).
  7. Call `revoke_all_active(uow, usuario_id=usuario_id)` on every successful update so the affected user must log in again; the operation commits atomically with the user/role changes through the single `UnitOfWork`.
  8. Re-read roles and return `UsuarioAdminRead`.
- Role validation happens in the schema (`Literal` + `min_length=1`); unknown roles or empty lists produce `400` with `body.roles` field errors and nothing is written. Unknown body fields are rejected by `BaseSchema.extra="forbid"`.
- Rationale: revoke on every successful edit (not only when roles change) matches the user story note "Invalidar refresh tokens del usuario modificado", avoids comparing role sets and guarantees the next login carries fresh claims. Existing access tokens remain stateless-valid until natural expiry, but `get_current_user` reads roles from the database, so permission checks update immediately. Alternative: revoke only when roles change — rejected for simpler, uniform behavior.

### 4. Last active administrator protection

- Definition: an active administrator is a non-soft-deleted `Usuario` with `activo = true` holding the `ADMIN` role.
- Guard helper `assert_admin_remains(uow, *, target, current_roles, removing_admin: bool, deactivating: bool)`:
  - Triggered only when `target.activo` is true and `"ADMIN" in current_roles` and (`removing_admin` or `deactivating`).
  - Calls `admin_usuarios.get_active_admin_ids_for_update()` to lock active administrator rows, then checks whether any locked id differs from `target.id`. If none remains → `ConflictError("At least one active ADMIN must remain.")` (`409`).
  - Because the check and the update share one `UnitOfWork`, a conflict rolls back without touching roles, state or refresh tokens.
- Applied in `actualizar_usuario` (when desired roles omit `ADMIN` for an active admin) and in `cambiar_estado` (when deactivating an active admin). Adding roles, editing data, reactivating users or operating on an already-inactive admin do not trigger the guard unless they would remove the last active admin.
- Alternative: count admins without locking — rejected because two concurrent demotions/deactivations could leave zero active admins.

### 5. Activation/deactivation (`PATCH /admin/usuarios/{id}/estado`)

- `cambiar_estado(uow, *, usuario_id, actor, activo)`:
  1. Load non-deleted target (`404` if missing).
  2. If `target.activo and not activo` and target holds `ADMIN`, run the last-admin guard.
  3. Update `activo` via `uow.usuarios.update`.
  4. When transitioning to inactive (`activo=false`), call `revoke_all_active(uow, usuario_id=usuario_id)` in the same transaction.
  5. Reactivation only flips the flag; previously revoked tokens remain revoked and no new tokens are issued by this endpoint.
  6. Return `UsuarioAdminRead` with roles.
- No `DELETE` is used and historical `pedidos` rows are not touched, satisfying US-055 preservation. Idempotent repeated calls succeed and return the current state.

### 6. Login rejection for deactivated accounts

- In `backend/app/modules/auth/service.py`, import `ForbiddenError` and after verifying the password:
  ```python
  if not user.activo:
      raise ForbiddenError("Cuenta desactivada")
  ```
  The order is deliberate: correct credentials on an inactive account → `403` with that `detail` and no tokens; wrong password on an inactive account still hits the existing `401` path with the shared `INVALID_CREDENTIALS_DETAIL`, so account state is not disclosed. Unknown email behavior is unchanged.
- Reuse existing `ForbiddenError` (RFC 7807 `403`, `type: urn:foodstore:error:forbidden`). The router's `UnitOfWork` exits via rollback when the exception propagates; nothing was written.
- No change to `get_current_user` or `/auth/refresh`: deactivation already revokes refresh tokens, so refresh attempts return `401` through the existing rotation/replay path. Already-issued access tokens keep working until natural expiry (same stateless policy as logout); role/state enforcement on admin actions still uses database roles.
- Alternatives: add `activo` check inside `get_current_user` (rejects active sessions on the next request) — not required by US-055 and would change the stateless access-token contract; checking `activo` before password — rejected because it leaks account state.

### 7. Frontend admin users feature, page and login handling

- `frontend/src/shared/api/usuarios-admin.ts` (re-exported from `shared/api/index.ts`):
  - Types `AdminUser` (`id`, `nombre`, `apellido`, `email`, `roles: Role[]`, `activo`, `created_at`), `AdminUserListParams` (`skip?`, `limit?`, `busqueda?`, `rol?`), `AdminUserListResponse`, `UpdateAdminUserPayload` (`nombre`, `apellido`, `email`, `roles`).
  - Functions: `getAdminUsers(params)` → `GET /admin/usuarios` (only defined params), `updateAdminUser(id, payload)` → `PUT /admin/usuarios/{id}`, `setAdminUserStatus(id, activo)` → `PATCH /admin/usuarios/{id}/estado`.
- `frontend/src/features/users-admin/` (FSD feature, no imports from `pages`):
  - `model/use-admin-users.ts`: `adminUsersQueryKey(params) => ['admin', 'usuarios', 'list', params]`; `useAdminUsers(params)` with `keepPreviousData`; `useUpdateAdminUser()` and `useSetAdminUserStatus()` mutations that invalidate the `['admin', 'usuarios']` prefix on success. When the mutated user is the current session user, also call `me()` and `setUser()` on `authStore` so navigation reflects changed roles, then invalidate queries.
  - `model/errors.ts`: map admin mutation errors — `400` field errors (strip `body.` prefix; collapse `roles.*` to the `roles` field), `409` friendly messages for duplicate email and last-active-admin (`No se puede quedar el sistema sin un administrador activo.`), fallback to `errorMessageFor(toApiError(error)).message`.
  - `model/format.ts`: registration date formatter using `es-AR` date style (local to feature to avoid cross-feature imports).
  - `ui/RoleBadges.tsx`, `ui/UserStatusBadge.tsx`: presentational role badges and `Activo`/`Inactivo` badge.
  - `ui/UserEditForm.tsx`: name, surname, email, and four role checkboxes; local validation (required, email format, at least one role); submits `UpdateAdminUserPayload`; displays field errors and 409 message while preserving values; uses `Button`/`Input` from `shared/ui`.
  - `index.ts` public exports.
- `frontend/src/pages/admin-usuarios/ui/AdminUsuariosPage.tsx`:
  - Holds debounced search (300 ms like `GestionPedidosPage`), role filter select (all four roles + Todos), `skip`/`limit=10` pagination, table with columns Usuario (nombre + apellido), Email, Roles (badges), Registro (date), Estado (badge), Acciones (Editar, Activar/Desactivar).
  - `useAdminUsers(params)`; loading skeleton/`role="status"`, error `role="alert"` via error mapper, empty message.
  - Edit opens `Modal` with `UserEditForm`; activate/deactivate opens a confirmation `Modal`; mutation errors shown in the page/modal alert; successful mutations invalidate list and close dialogs.
  - Buttons for the current admin remain available; API 409 is surfaced when the operation is blocked.
- `frontend/src/app/router.tsx`: add `/admin/usuarios` branch in `routeElement` returning `<AdminUsuariosPage />`. The existing `NAV_GROUPS` item and `RequireRole` grouping already enforce `ADMIN`; no navigation/guard changes.
- Login deactivated message: in `features/auth/model/errors.ts` add `ACCOUNT_DISABLED_MESSAGE = 'Cuenta desactivada. Contactá a un administrador.'` and a `403` branch in `mapAuthError` returning `{ form: ACCOUNT_DISABLED_MESSAGE, fields: {} }`. `use-login.ts` already only stores tokens after the request succeeds, so a `403` leaves no session and does not navigate; `skipAuthRefresh` already prevents renewal. The existing global `403` toast in `http-client` remains unchanged.
- Rationale: matches the established FSD layout (`features/order-visibility` + `pages/gestion-pedidos`) and TanStack Query cache patterns; avoids adding new dependencies.

### 8. Testing and verification

- Backend `backend/tests/modules/admin/`:
  - `conftest.py` mirroring `tests/modules/users/conftest.py` with `ADMIN_BASE = "/api/v1/admin/usuarios"`, ASGI client and `auth_headers(user_id, email, roles)`.
  - Helpers to seed users with roles/`activo=false` and to query stored users/roles/tokens.
  - Listing tests: pagination defaults/bounds, deterministic order, fields, active included/deleted excluded, search by name/email case-insensitive, role filter, invalid `rol`/`limit` → `400`.
  - Authorization tests: `401` without token, `403` for `CLIENT`/`STOCK`/`PEDIDOS` on all three endpoints.
  - Edit tests: success; lowercase email normalization; duplicate email `409` no partial change; invalid/empty roles `400`; unknown field `400`; unknown/deleted user `404`; role diff preserves existing assignments and sets `asignado_por_id`; all active refresh tokens revoked after edit; next refresh `401`; new login token carries new roles.
  - Last-admin tests: last active admin role removal `409` (roles and tokens unchanged), last active admin deactivation `409`; allowed with another active admin; inactive other admin does not count; concurrent demotion serialization if feasible.
  - State tests: deactivation returns `activo=false`, revokes tokens, login `403`; reactivation returns `activo=true`, login succeeds, old refresh still `401`; invalid body `400`; unknown user `404`; historical orders unchanged.
  - Auth tests: disabled user correct password → `403` with `Cuenta desactivada`; disabled wrong password → `401` same detail as invalid credentials; active login unchanged.
- Frontend tests:
  - `shared/api/usuarios-admin.test.ts` for URLs, params, payloads; `shared/api/index.ts` exports.
  - `features/users-admin/model/*.test.ts(x)` for query keys, query/mutation hooks (mocked API, invalidation, self-user refresh), error mapping.
  - `pages/admin-usuarios/ui/AdminUsuariosPage.test.tsx` for table rendering, search debounce, role filter, pagination, loading/error/empty, edit modal success/400/409, state confirmation and refresh.
  - `app/router.test.tsx`: `/admin/usuarios` renders the users page for `ADMIN` (no placeholder), `CLIENT`/`STOCK`/`PEDIDOS` see 403.
  - `features/auth/model/errors.test.ts` and `features/auth/ui/LoginForm.test.tsx` for the `403` deactivated-account message and unchanged `401` behavior.
- Commands: backend `pytest` with `TEST_DATABASE_URL` and verify `alembic upgrade head` stays at current head with no new migration; frontend `npm test`, `npm run typecheck`, `npm run build`; `openspec validate 15-users-admin --strict`.

## Risks / Trade-offs

- [Concurrent admin demotions/deactivations] → Guard locks active admin rows with `SELECT ... FOR UPDATE` inside the same transaction before mutating, preventing two operations from leaving zero active admins.
- [Admin edits own account and loses ADMIN role] → Refresh tokens are revoked; current access token stays valid until expiry but authorization uses DB roles, so the next admin request returns `403`. The UI refreshes `me()` after self-edits so the menu updates.
- [Email uniqueness vs soft-deleted users] → Uniqueness check includes soft-deleted rows (`incluir_eliminados=True`) and the database unique index is the backstop; `IntegrityError` maps to `409`.
- [Listing role filter duplicates] → Role filter uses an `IN` subquery on `usuario_roles`, not a join, so pagination totals stay accurate.
- [Search performance on `ILIKE`] → Acceptable for an administrative user table; queries are parameterized and bounded by `max_length=100`.
- [Deactivation does not immediately invalidate existing access tokens] → Same stateless policy as logout; refresh tokens are revoked so no new tokens are issued. If immediate lockout is ever required, `get_current_user` can be extended separately (out of scope).
- [Login 403 may also trigger the existing global 403 toast] → The login form displays the specific deactivated-account message; the toast behavior stays consistent with the `http-client` contract.
- [Deactivated last-admin edge cases] → Guard counts only active, non-deleted `ADMIN` holders; inactive admins do not count.

## Migration Plan

- No database migration is required; `usuarios.activo`, `usuarios.deleted_at`, `usuarios_roles` and `asignado_por_id` already exist.
- Deploy backend first (new admin module, router mount, login active check), then frontend (API client, feature, page, router branch, auth error mapping). Both are additive; existing auth/register/profile/order flows are unchanged except login now rejects `activo=false` accounts.
- Rollback: revert the backend and frontend commits. Data written by this change (`activo` flags, role assignments, refresh-token revocations) remains valid in the existing schema; no table or column is added. If the auth active check is rolled back, previously deactivated accounts could log in again until the backend change is restored.
