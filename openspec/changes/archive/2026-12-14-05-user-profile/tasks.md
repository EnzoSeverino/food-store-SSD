# Tasks

## 1. Backend own-profile API

- [x] 1.1 Add `app/modules/users/` (`schemas.py`, `service.py`, `router.py`) implementing `GET /api/v1/users/me`, `PATCH /api/v1/users/me`, and `POST /api/v1/users/me/password` using `get_current_user`, UoW, bcrypt verify/hash, email normalization/uniqueness checks, and `extra="forbid"` request schemas; register the router in `app/main.py`; verify the routes are present in the FastAPI app/OpenAPI schema.
- [x] 1.2 Add backend tests for own-profile read/update/password-change behavior (200/204 success, 401 without valid token, 409 duplicate email, 400 invalid/missing/unknown fields, 400 wrong current password, password stored as hash, responses omit `password_hash`) and verify the new pytest module passes.
- [x] 1.3 Update `README.md` with the new profile endpoints (methods, paths, auth/validation notes) and verify the documented contract matches the implemented routes and responses.

## 2. Frontend profile page

- [x] 2.1 Add typed profile API functions in `frontend/src/shared/api/` and export them, then implement `frontend/src/features/profile/` (TanStack Query hooks/mutations + TanStack Form forms) for loading profile, editing `nombre`/`apellido`/`email`, and changing password with RFC7807 field/error mapping; verify TypeScript checks for the new modules pass.
- [x] 2.2 Replace the `/perfil` placeholder with a real profile page in `frontend/src/pages/perfil/` that shows current user data, edit and password-change forms, loading/success/error states, syncs `authStore.setUser(...)` after a successful profile update, and clears password inputs after a successful password change; update the `/perfil` route description in `README.md`; verify the route renders the new page in the app.
- [x] 2.3 Add frontend tests for the profile flow (renders current profile data, successful edit updates displayed data/store, validation/conflict errors shown, password-change success clears fields, incorrect-current-password/invalid-new-password errors shown) and verify the targeted Vitest suite passes.

## 3. Integration verification

- [x] 3.1 Run the relevant backend/frontend test commands for the touched profile modules and a frontend typecheck/build sanity check; verify all pass and the change is ready for apply/verification review.
