# Design

## Context

See `proposal.md` (Why/What). The repo is a FastAPI + SQLModel async backend and a React/Vite frontend with TanStack Query and Zustand (`02`/`04` foundations, `03` auth/RBAC, `05` profile). Current state relevant to this change:

- Auth/ownership primitives exist: `get_current_user` resolves the user from the JWT `sub` and returns roles; profile endpoints (`/api/v1/users/me`) already scope by the authenticated identity. No client-supplied user id is trusted.
- Persistence pattern is established: SQLModel models under `app/modules/*/model.py`, `BaseRepository` + `UnitOfWork` (`app/core/uow.py`), `TimestampMixin`/`utc_now`, soft-delete fields where needed, Alembic migrations under `backend/alembic/versions` (latest: `c3d4e5f6a7b8_create_productos_tables.py`), and `app/db/base.py` imports all models for metadata/autogenerate.
- API/error pattern is established: routers registered in `app/main.py` under `/api/v1`, Pydantic schemas extending `BaseSchema`, domain errors (`NotFoundError`, `ConflictError`, `InputValidationError`) mapped to RFC 7807.
- Frontend pattern is established: `shared/api` axios client (`api`) + typed API functions exported via `shared/api/index.ts`, feature hooks using TanStack Query keys/mutations, pages under `pages/*` wired in `app/router.tsx`. The nav matrix (`shared/config/navigation.ts`) already contains a `Mis Direcciones` item pointing to `/direcciones`, but there is no route/page for it yet; `/perfil` is treated as an authenticated-only path (not derived from nav roles) in the router.
- There is no `Direccion`/`DireccionEntrega` model, no `/direcciones` router, and no addresses UI. The directions module folder exists but is empty (only `__init__.py`).

Constraints: follow existing module/UoW/error conventions; keep ownership strict (404 for non-owned resources); keep default-address invariants consistent under concurrent requests; no new external dependencies. Planning only (no code in this change).

## Goals / Non-Goals

**Goals:**
- Deliver the `direcciones` capability (spec) end-to-end: persisted owned addresses, default-address rules, authenticated API, and a "Mis direcciones" page.
- Make default-address invariants transactional (single default per user; first-address-default; safe reassignment on delete/set-default).
- Reuse existing auth, UoW, validation, and frontend data-fetch/form patterns so `11-orders-creation` can consume a stable address contract.

**Non-Goals:**
- Order creation/checkout address snapshot (change `11`).
- Admin management of other users' addresses, address sharing, or geocoding/autocomplete.
- Changing existing auth/profile/RBAC contracts or the nav/guard semantics beyond adding the addresses route/link needed for this capability.

## Decisions

### 1. Data model: dedicated `direcciones` module + `DireccionEntrega` table
- **Decision**: Create `app/modules/direcciones/model.py` with `DireccionEntrega` (SQLModel, table `direcciones`) containing: `id` (BigInteger PK), `usuario_id` (FK `usuarios.id`, indexed, ON DELETE CASCADE), `calle` (String, required), `numero` (String, required to allow `123B`/`s/n`), `piso_departamento` (String, nullable/optional), `ciudad` (String, required), `codigo_postal` (String, required), `es_principal` (bool, not null, default false), and `created_at`/`updated_at` timestamps (same mixin/style as existing models). No soft delete (addresses are user-owned mutable data; hard delete matches US-027 and simplifies "reassign default" with no resurrected rows). 
- **Rationale**: Matches the ERD/domain in docs (US-024..028, RN-DI01..03) and keeps a clean vertical slice consistent with `categorias`/`ingredientes`/`productos`. `numero`/`codigo_postal` as strings avoid losing formatting/leading zeros.
- **Alternatives**: (a) Soft-delete addresses — rejected because US-027 states "elimina" and soft-deleted rows complicate the uniqueness/default invariant and listing; snapshotting for orders is handled by `11` copying address data, not by keeping the row alive. (b) Generic `Address` value object shared across modules now — deferred; only delivery addresses are in scope.

### 2. Default-address invariant enforced in the service transaction (with a partial unique index)
- **Decision**: Enforce "at most one principal per user" in the service layer inside a single UoW/transaction, and also add a Postgres partial unique index on (`usuario_id`) WHERE `es_principal = true` as a safety net. Algorithm:
  - **Create**: lockless read of "does user have any address?" (or count) inside the tx; set `es_principal = (count == 0)`. Insert.
  - **Set principal** (`PATCH /{id}/principal`): load target by id scoped to current user (404 if missing/not owned). In the same tx set `es_principal=false` for all other addresses of that user (single bulk UPDATE) then set target `es_principal=true`. Idempotent if already principal.
  - **Delete**: load target scoped to user (404 if not owned). If it was principal, pick a deterministic replacement among remaining addresses (most recent `updated_at`, tie-breaker highest `id`) and mark it principal in the same tx, then delete the target. If none remain, nothing to reassign.
- **Rationale**: The UoW transaction gives atomicity required by RN-DI02/US-028. The partial unique index prevents double-defaults under races (e.g., concurrent "first address" creates) — on conflict the tx rolls back and the request surfaces a conflict/validation error; the common path is uncontended. Bulk UPDATE for demotion avoids loading all rows.
- **Alternatives**: (a) Service-only check without DB constraint — rejected (race window). (b) `SELECT ... FOR UPDATE` on the user row to serialize — workable but adds locking on `usuarios`; the partial unique index + tx is simpler and matches Postgres strengths. (c) DB trigger to demote others — rejected as hidden logic harder to test/migrate in this codebase's style.

### 3. Ownership: always scope by authenticated user; 404 on foreign ids
- **Decision**: Every repository query/mutation is filtered by `usuario_id == current_user.id` (from `get_current_user`). `get_by_id_for_user`/scoped updates/deletes return not-found when the row exists but belongs to someone else. No endpoint accepts a user id from the client. The list endpoint never takes a user filter.
- **Rationale**: Directly satisfies RN-DI03/US-025-027 and the "ownership by authenticated identity / no client-supplied user id" spec scenarios; 404 avoids leaking existence (same posture as hidden resources).
- **Alternatives**: (a) 403 on foreign-owned id — leaks existence; rejected per spec. (b) Admin override — out of scope.

### 4. API shape and module layout
- **Decision**: New module `app/modules/direcciones/` with `model.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`, `__init__.py`. Router prefix `/direcciones`, tag `direcciones`, all endpoints require authentication (`Depends(get_current_user)`; no role restriction beyond being authenticated — any authenticated user manages their own addresses, consistent with profile). Endpoints:
  - `GET /api/v1/direcciones` -> `200` list of own addresses (ordered by `es_principal desc, updated_at desc, id desc` for stable UX).
  - `POST /api/v1/direcciones` -> `201` created address (body: calle, numero, piso_departamento?, ciudad, codigo_postal).
  - `PUT /api/v1/direcciones/{direccion_id}` -> `200` updated address (same body shape).
  - `DELETE /api/v1/direcciones/{direccion_id}` -> `204`.
  - `PATCH /api/v1/direcciones/{direccion_id}/principal` -> `200` (or `204`) sets default; idempotent. 
  Response schema: `id, calle, numero, piso_departamento, ciudad, codigo_postal, es_principal` (and optionally timestamps not required by spec; keep minimal). Register router in `main.py`, model in `db/base.py`, repository in `UnitOfWork` (`direcciones`).
- **Rationale**: Mirrors existing module conventions (see categorias/users) and the exact endpoint set implied by US-024..028. PUT for full update matches US-026 note; PATCH for the principal action matches US-028.
- **Alternatives**: (a) Nest under `/users/me/direcciones` — also valid; rejected to match the US notes (`/api/direcciones`) and keep a clean resource. (b) `is_default` naming in English — we follow the domain's Spanish naming (`es_principal`) consistent with existing models/fields.

### 5. Frontend: feature `addresses` + page + route at `/direcciones`
- **Decision**: Add `shared/api/addresses.ts` (typed functions + exported types) wired through `shared/api/index.ts`. Add `features/addresses/` (model hooks: `useAddresses` query key `['direcciones','me']`, mutations for create/update/delete/setPrincipal with invalidation; `ui/` form + list + item). Add `pages/direcciones/index.ts` + `ui/DireccionesPage.tsx` rendering the feature. Wire route in `app/router.tsx`: add `/direcciones` as an authenticated-only route (same treatment as `/perfil` — add to `AUTHENTICATED_ONLY_PATHS` or a small authenticated-only list) because the nav already lists it for CLIENT/ADMIN but it must be reachable to any authenticated user managing their own data; alternatively register via nav roles — but to guarantee any authenticated user (and mirror profile) we mount it under `RequireAuth` explicitly. Also keep the nav item (already present) pointing to `/direcciones`. 
- **Rationale**: Reuses established TanStack Query/Form + `api` client patterns; keeps nav/route consistent. Explicit authenticated-only route avoids accidental role gating that would block a legitimate authenticated user.
- **Alternatives**: (a) Place under `/perfil/direcciones` nested route — possible, but nav already points to `/direcciones` and a flat path is simpler. (b) Reuse profile page with tabs — mixes concerns; separate page matches US and nav.

### 6. Validation and error semantics
- **Decision**: Reuse `BaseSchema` (extra=forbid, trimmed strings) for request bodies; required non-empty `calle/numero/ciudad/codigo_postal` with reasonable max lengths; `piso_departamento` optional. Invalid payload -> 400 field errors (existing handler). Not-found/foreign -> `NotFoundError` (404). Unique-index race on principal -> translate DB integrity error to a conflict/400-safe response (or retry-safe idempotent handling) in service; normal flows prevent it.
- **Rationale**: Consistent with existing validation/error contract and the spec's 400/404 cases.

## Risks / Trade-offs

- [Concurrent first-address creates produce two principals] → Mitigation: partial unique index on (`usuario_id`) WHERE `es_principal = true` + transaction; handle integrity error gracefully.
- [Delete-default reassignment picks a "surprising" address] → Mitigation: deterministic rule (most recently updated, then highest id) documented in spec/design and covered by tests.
- [Route/nav mismatch for `/direcciones`] → Mitigation: explicit authenticated-only route in `router.tsx` + keep existing nav item; confirm in tests/manual wiring.
- [No soft delete means hard-deleted addresses cannot be audited] → Mitigation: acceptable per US-027; order snapshotting in change `11` preserves delivery data on orders.
- [String lengths/format for postal code vary] → Mitigation: permissive trimmed string with max length (not country-specific) to avoid false rejects; can tighten later with a spec change.

## Migration Plan

1. Add `DireccionEntrega` model and import it in `app/db/base.py` so metadata sees it.
2. Generate Alembic migration `create_direcciones_table` (after `c3d4e5f6a7b8`) creating `direcciones` with FK to `usuarios` (ON DELETE CASCADE), indexes on `usuario_id`, and a partial unique index for one principal per user.
3. Apply migration (`alembic upgrade head`) in environments; rollback is `alembic downgrade -1` which drops the table/indexes (safe since feature is new, no FK dependents yet; `11` will add snapshots, not FKs to this table).
4. Deploy backend then frontend; feature is additive and gated by auth.

## Open Questions

- None blocking: the default-address reassignment rule on delete (most-recently-updated remaining, tie-breaker highest id) is a reasonable deterministic choice that does not change the spec's observable guarantee ("exactly one remaining becomes default") and is documented here for implementation/tests.
