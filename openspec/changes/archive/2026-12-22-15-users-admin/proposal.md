# Proposal

## Why

The `ADMIN` role and the administration shell already exist, but admins have no way to list user accounts, correct their data, assign roles, or deactivate them (US-005, US-053, US-054, US-055). In addition, `POST /auth/login` ignores `usuarios.activo`, so a deactivated account can still sign in. This change opens OLA 5 with account administration and closes that login gap.

## What Changes

- Add the `usuarios-admin` capability with three `ADMIN`-only endpoints under `/api/v1/admin/usuarios`:
  - `GET /api/v1/admin/usuarios`: non-deleted users with name, email, roles, active status and registration date; case-insensitive search by name or email; filter by role; mandatory pagination with total.
  - `PUT /api/v1/admin/usuarios/{id}`: edit `nombre`, `apellido`, normalized unique `email` and the user's roles (validated against `ADMIN`, `STOCK`, `PEDIDOS`, `CLIENT`, at least one role). Role changes update the `usuarios_roles` M2M diff recording `asignado_por_id` and revoke all active refresh tokens so the affected user must log in again with the new roles. Removing `ADMIN` from the last active administrator is rejected with `409`.
  - `PATCH /api/v1/admin/usuarios/{id}/estado`: activate or deactivate the account (`activo`). Deactivation revokes all active refresh tokens and blocks future logins; reactivation re-enables login. The last active administrator cannot be deactivated (`409`). Historical orders and user data are preserved (no physical or soft delete).
- Update `POST /api/v1/auth/login` so a user with `activo = false` receives `403` ("Cuenta desactivada") after password verification, while wrong credentials keep the existing indistinguishable `401`. The login form shows the deactivated-account message.
- Replace the `/admin/usuarios` placeholder with the admin users panel: table with name, email, role badges, status and registration date; search, role filter and pagination; edit form; activate/deactivate action; loading, error and empty states; invalidate affected queries after mutations.
- Add backend and frontend tests, and update README endpoint/route documentation. No Alembic migration is needed: `usuarios.activo`, `usuarios.deleted_at`, the composite `usuarios_roles` primary key and `asignado_por_id` already exist.

## Capabilities

### New Capabilities

- `usuarios-admin`: admin account management — user listing with search/filter/pagination, user data and role editing with email/role validation, last-active-administrator protection, activation/deactivation with login blocking and refresh-token revocation, and the admin users panel UI.

### Modified Capabilities

- `auth`: login rejects deactivated accounts with `403`, and the login form presents the deactivated-account message.

## Impact

- **Backend**: new `app/modules/admin/` module (router, schemas, repository, service), `app/modules/auth/service.py` active-account check, `app/main.py` router mount; adds no migration or dependency. Reuses `require_role`, `get_current_user`, `UnitOfWork` and `revoke_all_active`.
- **APIs**: `GET /api/v1/admin/usuarios`, `PUT /api/v1/admin/usuarios/{id}`, `PATCH /api/v1/admin/usuarios/{id}/estado`; `POST /api/v1/auth/login` gains `403` for deactivated accounts.
- **Frontend**: admin users client in `shared/api`, new `features/users-admin` feature, new `pages/admin-usuarios` page replacing the `/admin/usuarios` placeholder, and login error mapping for the deactivated-account `403`.
- **Data/schema**: no schema change; soft-deleted users remain excluded from listings while `activo` distinguishes inactive accounts. Historical orders are untouched.
- **Out of scope**: self-service registration/login (already in `03`), own profile editing (`05`), metrics (`16`), system configuration (`17`), physical deletion of users.
