# Design

## Context

The backend already uses a feature-first module pattern (`model`, `schemas`, `repository`, `service`, `router`) with SQLModel, async `UnitOfWork`/`BaseRepository`, RFC 7807 errors, and role guards (`STOCK`/`ADMIN`) as shown by `categorias`. The frontend already has a protected `/gestion/ingredientes` navigation entry and a categories management page pattern (TanStack Query hooks, shared API client, modal form, error mapping). See `proposal.md` for motivation and `specs/ingredientes/spec.md` for behavior.

Constraints:
- Follow existing `/api/v1` routing, Pydantic validation, and RFC 7807 error envelope.
- Preserve soft-delete/audit conventions (`deleted_at`, `created_at`, `updated_at`).
- Do not implement product-ingredient association (change 08); this change only prepares safe ingredient data.

## Goals / Non-Goals

**Goals:**
- Deliver a complete ingredient management vertical slice (DB + API + UI) for US-011..US-014.
- Enforce case-insensitive uniqueness among active ingredients at both service and database layers.
- Provide paginated listing and allergen filtering for management screens and future consumers.
- Keep deleted ingredients hidden from default reads while retaining records for historical references.

**Non-Goals:**
- Product-ingredient linking, catalog allergen exclusion filters, or stock/catalog behavior (change 08).
- Public/anonymous ingredient endpoint.
- Bulk import, ingredient categories, or audit history UI beyond existing timestamps.

## Decisions

### 1. Module shape mirrors `categorias`
- **Decision:** Add `backend/app/modules/ingredientes/` with `model.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`, and register the router in `app.main`.
- **Rationale:** Minimizes cognitive load and matches established UoW/repository/service boundaries.
- **Alternatives:** Reuse a generic CRUD controller. Rejected because ingredient rules (case-insensitive uniqueness, allergen filter, soft-delete semantics) need explicit domain logic.

### 2. Persistence uses soft-delete plus active-name uniqueness index
- **Decision:** Create `ingredientes` table with `id` (bigint PK), `nombre` (varchar 100, required), `es_alergeno` (bool, required, default false), audit timestamps, and `deleted_at`. Add a partial unique index on `lower(nombre)` where `deleted_at IS NULL`.
- **Rationale:** DB-level constraint prevents race-condition duplicates; partial index allows the same name only after soft delete while keeping active names unique case-insensitively.
- **Alternatives:** App-only uniqueness check. Rejected as racy. Global unique index including deleted rows. Rejected because it would block recreating a legitimately retired name.

### 3. API contract is management-only and paginated
- **Decision:** Expose `GET /api/v1/ingredientes?skip=&limit=&es_alergeno=`, `POST /api/v1/ingredientes`, `PUT /api/v1/ingredientes/{id}`, `DELETE /api/v1/ingredientes/{id}`. All endpoints require `STOCK` or `ADMIN`. List returns the shared paginated shape (`items`, `total`, `skip`, `limit`).
- **Rationale:** Satisfies US-011..US-014 and spec authorization; keeps contract consistent with existing pagination/error conventions.
- **Alternatives:** Non-paginated list. Rejected because US-012 requires pagination. Public GET. Rejected because scope/spec define protected management.

### 4. Service owns normalization and conflict mapping
- **Decision:** Service trims/sanitizes name, rejects blank names, checks active case-insensitive conflicts (excluding self on update), and maps DB uniqueness violations to the standard conflict/validation error envelope.
- **Rationale:** Centralizes business rules and gives stable API errors even under concurrent requests.
- **Alternatives:** Rely only on DB exception. Rejected because field-level messages would be inconsistent.

### 5. Frontend follows categories management pattern
- **Decision:** Add a typed `shared/api/ingredientes` client, TanStack Query hooks/mutations, and an `Ingredientes` management page with list/filter, allergen badge, create/edit modal, and delete confirmation. Wire route `/gestion/ingredientes` behind the existing role guard.
- **Rationale:** Reuses proven UI patterns and keeps role/navigation behavior consistent.
- **Alternatives:** Inline ad-hoc fetches in page. Rejected because it bypasses shared API/query conventions.

## Risks / Trade-offs

- [Partial unique index syntax differs by DB] → Use PostgreSQL-compatible Alembic/index definition matching project DB; cover with API tests.
- [Soft-deleted name can be recreated] → Acceptable by spec (uniqueness applies to active ingredients); historical rows remain distinct by id.
- [Future product association may need ingredient lookup rules] → Repository/service expose active-only reads by default; change 08 can add explicit include-deleted/internal methods when needed.
- [Frontend route exists in nav but page missing] → Add page + router wiring in same change to avoid dead navigation.

## Migration Plan

1. Add Alembic migration creating `ingredientes` table, timestamps, `deleted_at`, and partial unique lower-name index for active rows.
2. Deploy backend with new router; run migration before serving traffic.
3. Deploy frontend page/route using existing auth guards.
4. Rollback: revert frontend/backend code and downgrade Alembic migration (drops table/index) only if no dependent product-ingredient data exists; otherwise keep table and disable UI entry.

## Open Questions

- None blocking. Pagination defaults/limits follow existing shared pagination settings; delete response uses `204 No Content` for consistency with categories.
