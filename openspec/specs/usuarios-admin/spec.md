# usuarios-admin Specification

## Purpose

Admin account management for the food store: listing, searching and filtering users, editing their data and roles, and activating or deactivating accounts while protecting the last active administrator and revoking sessions when access changes.

## Requirements

### Requirement: Listado administrativo de usuarios

`GET /api/v1/admin/usuarios` SHALL return a paginated collection (`items`, `total`, `skip`, `limit`) of non-soft-deleted users. Each item MUST include `id`, `nombre`, `apellido`, `email`, `roles`, `activo` and `created_at`. Pagination MUST default to `skip=0` and `limit=20` (bounds `1..100`), and results MUST be deterministically ordered newest first.

#### Scenario: Listado paginado con estado de cuenta
- **GIVEN** two active users and one deactivated user, plus a soft-deleted user
- **WHEN** an `ADMIN` requests `GET /api/v1/admin/usuarios`
- **THEN** the response is `200` with `items`, `total`, `skip`, `limit`, each item includes `roles`, `activo` and `created_at`, active and inactive users are listed, and the soft-deleted user is excluded

#### Scenario: Búsqueda por nombre o email
- **GIVEN** users named `Ada Lovelace` (`ada@example.com`) and `Grace Hopper` (`grace@example.com`)
- **WHEN** an `ADMIN` filters with `busqueda=ADA` or `busqueda=grace@`
- **THEN** only the matching user is returned and `total` reflects the filtered count, matching case-insensitively

#### Scenario: Filtro por rol
- **GIVEN** users with roles `ADMIN`, `STOCK` and `CLIENT`
- **WHEN** an `ADMIN` filters with `rol=STOCK`
- **THEN** only users holding the `STOCK` role are returned and the total reflects that filter

#### Scenario: Parámetros de consulta inválidos
- **WHEN** an `ADMIN` sends a `rol` outside the four fixed roles or a `limit` outside `1..100`
- **THEN** the system responds `400` with an `errors` entry identifying the offending query field

### Requirement: Autorización exclusiva de ADMIN en la administración de usuarios

All `/api/v1/admin/usuarios` endpoints SHALL require a valid Bearer access token and the `ADMIN` role resolved from current database assignments. Missing or invalid tokens MUST respond `401`; authenticated `CLIENT`, `STOCK` or `PEDIDOS` users MUST respond `403` and cause no changes.

#### Scenario: Petición sin token
- **WHEN** a request without a valid access token calls any admin users endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Rol insuficiente
- **GIVEN** authenticated users with only `CLIENT`, `STOCK` or `PEDIDOS` roles
- **WHEN** any of them calls a listing, edit or state endpoint
- **THEN** the system responds `403` and no user, role or token changes

#### Scenario: ADMIN autorizado
- **GIVEN** an authenticated user with the `ADMIN` role
- **WHEN** the user calls the admin users endpoints
- **THEN** the request is authorized

### Requirement: Edición de datos y roles de usuario

`PUT /api/v1/admin/usuarios/{id}` SHALL replace `nombre`, `apellido`, `email` and `roles` of a non-deleted user and return the updated user. `email` MUST be normalized to lowercase and unique; `roles` MUST contain at least one role from `ADMIN`, `STOCK`, `PEDIDOS`, `CLIENT`. Unknown ids MUST respond `404`, duplicate emails `409`, invalid/empty roles or unknown body fields `400` with `errors`, and no partial change may persist.

#### Scenario: Edición exitosa
- **GIVEN** an existing user
- **WHEN** an `ADMIN` sends valid `nombre`, `apellido`, `email` and `roles`
- **THEN** the system responds `200` with the updated user and its `roles`, `activo` and `created_at`

#### Scenario: Email duplicado
- **GIVEN** another user already registered with `taken@example.com`
- **WHEN** an `ADMIN` updates a user to `TAKEN@example.com`
- **THEN** the system responds `409` and the target user's data and roles remain unchanged

#### Scenario: Email normalizado
- **WHEN** an `ADMIN` updates a user's email to `New.User@Example.com`
- **THEN** the persisted and returned email is `new.user@example.com`

#### Scenario: Roles inválidos o vacíos
- **WHEN** an `ADMIN` sends an unknown role code, an empty roles list or a role outside the four fixed roles
- **THEN** the system responds `400` with `errors` entries identifying `body.roles` and makes no change

#### Scenario: Usuario inexistente
- **WHEN** an `ADMIN` updates an id that does not exist or is soft-deleted
- **THEN** the system responds `404` with the standard error envelope

#### Scenario: Campo desconocido en el cuerpo
- **WHEN** the body includes a field not declared by the edit contract, such as `activo` or `password_hash`
- **THEN** the system responds `400` with a field error and makes no change

### Requirement: Revocación de sesiones al editar usuario

Every successful `PUT /api/v1/admin/usuarios/{id}` SHALL revoke all active refresh tokens of the target user in the same transaction as the update. The next refresh attempt by that user MUST respond `401` and a subsequent login MUST issue tokens carrying the updated roles. Role assignments MUST be stored without duplicates and record the acting administrator in `asignado_por_id` for new assignments.

#### Scenario: Cambio de rol revoca refresh tokens
- **GIVEN** a user with an active refresh token and role `CLIENT`
- **WHEN** an `ADMIN` updates the user's roles to `STOCK` or `ADMIN`
- **THEN** the active refresh token is revoked, its next refresh responds `401`, and a new login returns an access token whose roles include the new role

#### Scenario: Edición de datos también revoca refresh tokens
- **GIVEN** a user with an active refresh token
- **WHEN** an `ADMIN` successfully edits only the user's name
- **THEN** all active refresh tokens of that user are revoked

#### Scenario: Asignaciones de rol sin duplicados
- **GIVEN** a user with role `CLIENT`
- **WHEN** an `ADMIN` updates roles to include `CLIENT` and `PEDIDOS`
- **THEN** the user has exactly one row per role, the new `PEDIDOS` assignment records the acting `ADMIN` in `asignado_por_id`, and the existing `CLIENT` assignment is preserved without duplication

### Requirement: Protección del último administrador activo

The system SHALL reject with `409` any edit or deactivation that would leave no active administrator. An active administrator is a non-soft-deleted user with `activo = true` and role `ADMIN`. The rejected operation MUST leave roles, active state and refresh tokens unchanged.

#### Scenario: Último ADMIN no puede quitarse el rol ADMIN
- **GIVEN** the only active administrator
- **WHEN** an `ADMIN` updates that account with roles that omit `ADMIN`
- **THEN** the system responds `409`, the account keeps the `ADMIN` role and its refresh tokens are not revoked

#### Scenario: Último ADMIN no puede ser desactivado
- **GIVEN** the only active administrator
- **WHEN** an `ADMIN` requests `PATCH /api/v1/admin/usuarios/{id}/estado` with `activo: false` for that account
- **THEN** the system responds `409` and the account remains active

#### Scenario: Con otro ADMIN activo la operación se permite
- **GIVEN** two active administrators
- **WHEN** one of them has `ADMIN` removed or is deactivated
- **THEN** the operation succeeds and the other active administrator remains

#### Scenario: Un ADMIN inactivo no cuenta como activo
- **GIVEN** the only other user holding `ADMIN` is inactive
- **WHEN** an `ADMIN` tries to remove `ADMIN` from or deactivate the remaining active administrator
- **THEN** the system responds `409` and the remaining active administrator is preserved

### Requirement: Activación y desactivación de cuentas

`PATCH /api/v1/admin/usuarios/{id}/estado` SHALL set the account's `activo` flag from the required boolean body `{"activo": true | false}` and return the updated user. Deactivation MUST revoke all active refresh tokens; reactivation MUST allow new logins without restoring revoked tokens. Unknown ids MUST respond `404`, invalid bodies `400`, and deactivation MUST NOT delete the user or alter historical orders.

#### Scenario: Desactivación de cuenta
- **GIVEN** an active user with active refresh tokens
- **WHEN** an `ADMIN` sends `{"activo": false}` for that user
- **THEN** the response is `200` with `activo: false` and all of the user's active refresh tokens are revoked

#### Scenario: Reactivación de cuenta
- **GIVEN** a deactivated user
- **WHEN** an `ADMIN` sends `{"activo": true}` for that user
- **THEN** the response is `200` with `activo: true`, a new login succeeds, and refresh tokens revoked during deactivation remain invalid

#### Scenario: Usuario inexistente o cuerpo inválido
- **WHEN** the target user does not exist or the body omits `activo` or sends a non-boolean value
- **THEN** the system responds `404` or `400` with the standard envelope, respectively, and makes no change

#### Scenario: Pedidos históricos intactos
- **GIVEN** a deactivated user with historical orders
- **WHEN** the account is deactivated
- **THEN** the order rows keep their owner, state and totals unchanged

### Requirement: Listado de usuarios en el panel de administración

The `/admin/usuarios` route SHALL be available only to `ADMIN` and SHALL render a table showing each user's name, email, role badges, registration date and active/inactive state. It MUST provide search by name/email, a role filter, pagination controls with total, and loading, error and empty states.

#### Scenario: Panel muestra usuarios y estados
- **GIVEN** an authenticated `ADMIN` and a paginated list containing active and inactive users
- **WHEN** the admin opens `/admin/usuarios`
- **THEN** the table shows each user's name, email, role badges, registration date and state

#### Scenario: Búsqueda y filtro por rol
- **GIVEN** the admin users panel is loaded
- **WHEN** the admin types a name/email search or selects a role filter
- **THEN** the list query is re-issued with `busqueda` or `rol` and pagination resets to the first page

#### Scenario: Paginación
- **GIVEN** more users than one page
- **WHEN** the admin navigates to the next or previous page
- **THEN** the page requests the corresponding `skip`/`limit` and displays the reported total

#### Scenario: Estados de carga, error y vacío
- **WHEN** the list is loading, fails, or returns no matches
- **THEN** the panel shows a loading state, an error alert, or an empty-results message, respectively

#### Scenario: Roles no ADMIN bloqueados
- **GIVEN** an authenticated `CLIENT`, `STOCK` or `PEDIDOS` user
- **WHEN** they navigate to `/admin/usuarios`
- **THEN** the 403 page is shown and the users panel is not rendered

### Requirement: Edición y cambio de estado desde el panel de administración

The admin users panel SHALL allow editing a user's `nombre`, `apellido`, `email` and `roles`, and activating or deactivating an account. Successful mutations MUST refresh the visible list; field-level `400` errors MUST appear next to their inputs and `409` conflicts MUST be shown while preserving the form data.

#### Scenario: Editar usuario desde el panel
- **GIVEN** the admin users panel with an existing user
- **WHEN** the admin opens the edit form, changes data/roles and saves
- **THEN** the edit request sends the new values, the list refreshes, and the updated user is shown

#### Scenario: Desactivar y reactivar desde el panel
- **GIVEN** an active user in the panel
- **WHEN** the admin confirms deactivation
- **THEN** the state request sends `activo: false`, the list refreshes, and the user shows as inactive; the inverse flow reactivates the account

#### Scenario: Error de validación o de conflicto
- **WHEN** the API responds `400` with field errors or `409`
- **THEN** field messages appear next to their inputs or the conflict message is displayed, and the entered values remain in the form

#### Scenario: Invalidación tras mutación exitosa
- **WHEN** an edit or state change succeeds
- **THEN** the users list query is invalidated and refetched so the table reflects server state
