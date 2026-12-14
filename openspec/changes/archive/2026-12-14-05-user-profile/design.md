# Design

## Context

See `proposal.md` for motivation. Current relevant state:

- Backend auth is implemented (`/api/v1/auth/register|login|refresh|logout|me`) with `UserResponse` (id, nombre, apellido, email, roles, created_at) and `get_current_user` that loads the user and roles from DB. No `users` router exists.
- `Usuario` stores `nombre`, `apellido`, `email` (lowercase, unique), `password_hash` (bcrypt), and audit fields. There is no `telefono` field.
- Frontend has an authenticated `/perfil` route (`RequireAuth`) that renders a placeholder page. `authStore` exposes `setUser` and `login/updateTokens`; session bootstrap already rehydrates via `/auth/me`.
- Shared API/UI patterns exist (typed `shared/api/*`, TanStack Query/Form, RFC7807 `ApiError` field mapping).

Constraints: no schema migration in this change; keep RFC7807 envelope; do not expose credential secrets; only the authenticated user can operate on their own profile.

## Goals / Non-Goals

**Goals:**
- Provide a clear own-profile contract for read, profile update, and password change.
- Reuse existing auth/security primitives (bcrypt, `get_current_user`, UoW, `UserResponse`).
- Deliver a real `/perfil` page with edit and password-change flows that keep session state consistent.

**Non-Goals:**
- Admin/user-management operations (US-053..055).
- Account deactivation/reactivation behavior (change 15).
- Adding new profile fields (e.g. phone) or DB migrations.
- Forced global session invalidation across devices beyond what the existing token model already provides.

## Decisions

### 1. API surface under `/api/v1/users/me`

Add a `users` module with an authenticated router:
- `GET /api/v1/users/me` → `200 UserResponse` (own profile; same shape as auth `/me`).
- `PATCH /api/v1/users/me` body `{nombre, apellido, email}` → `200 UserResponse`.
- `POST /api/v1/users/me/password` body `{current_password, new_password}` → `204 No Content`.

Rationale: keeps “profile” ownership explicit and RESTful while not breaking existing `/auth/me` consumers. `GET /users/me` may delegate to the same response builder as auth; duplication is minimal and explicit. Password change uses POST (action) and returns 204 with no secrets.

Alternatives considered:
- Reuse only `/auth/me` for PATCH: couples auth session endpoints with profile edits; less clear ownership.
- `PUT /users/me`: would imply full replacement; PATCH matches partial-edit semantics and avoids accidental field drops.

### 2. Validation and ownership rules

- All three endpoints require `get_current_user` (Bearer). Ownership is implicit (the token subject) — no user id in path, so no other-user access path exists.
- Profile update schema: `nombre`/`apellido` required (2-80, trimmed/non-empty as per shared string rules), `email` `EmailStr` normalized to lowercase, `extra="forbid"`.
- Email uniqueness: on change, if email belongs to another user (case-insensitive) return `409` conflict; if unchanged, allow.
- Password schema: `current_password` (string), `new_password` uses existing password policy (`PasswordStr`, min 8 / bcrypt-safe max). `extra="forbid"`.
- Wrong current password returns `400` with a field error on `current_password` (not 401, to avoid confusing session state). New password same-as-old is allowed unless implementation chooses to reject; spec does not require rejection (kept simple).

Alternatives considered:
- 401 for wrong current password: conflicts with session-expired meaning and client refresh handling.
- Include `telefono`: no DB column; adding it would require migration and expands scope.

### 3. Password update behavior

Verify current password with bcrypt; hash new password with existing hasher; persist via UoW. The endpoint does not return tokens and does not rotate the current access token. Existing refresh tokens are not revoked in this change (no “revoke all except current” mechanism is in scope); this is documented as a trade-off.

Alternatives considered:
- Revoke all refresh tokens: would log out other sessions but also risks invalidating the current session’s refresh flow without a reissue contract; safer to defer to a dedicated session-management change.

### 4. Frontend composition (FSD)

- `shared/api/users.ts` (or `profile.ts`) exports typed `getMyProfile`, `updateMyProfile`, `changeMyPassword` using `api`.
- `features/profile/` contains TanStack Query hooks/mutations and TanStack Form forms (`ProfileForm`, `ChangePasswordForm`) plus field/error mapping consistent with auth forms.
- `pages/perfil/` renders profile view + forms inside the existing shell; it reads current user from `authStore` and refreshes via query (`/users/me` or `/auth/me`) to show latest data.
- On successful profile update, call `authStore.setUser(...)` with returned user so navigation identity stays in sync without reload.
- On successful password change, clear password fields and show success; do not touch tokens.

Alternatives considered:
- Put forms directly in page: violates FSD layering used elsewhere (auth uses features).
- Store password in client state: never; only transient form state.

### 5. Testing

- Backend: API tests for GET/PATCH/POST password (happy path, 401 no token, 409 duplicate email, 400 invalid fields/unknown field, wrong current password, password policy). Assert no `password_hash` in responses.
- Frontend: render profile page with mocked API/store; test load display, successful edit updates store/UI, validation/conflict errors shown, password success clears fields, wrong-current-password error shown.

## Risks / Trade-offs

- [Email uniqueness race] → rely on DB unique constraint and translate integrity conflict to 409.
- [Password change does not revoke existing refresh tokens] → accepted for scope; document in release notes/future hardening. Mitigation: password hash changes immediately, so new logins require new password.
- [No `telefono` field despite US-062 text] → scoped to existing model fields; follow-up change can add field+migration.
- [Two “me” GET endpoints (`/auth/me`, `/users/me`)] → small surface duplication but preserves compatibility and clear module ownership.

## Migration Plan

1. Deploy backend (new endpoints) and frontend (new profile UI) together.
2. No DB migration. No config changes.
3. Rollback: remove users router registration and revert profile page/feature; existing auth flows unaffected.

## Open Questions

- None that change specs, approach, or task breakdown. (Phone field and refresh-token revocation on password change are explicitly deferred.)
