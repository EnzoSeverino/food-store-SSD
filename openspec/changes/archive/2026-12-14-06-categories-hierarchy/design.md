# Design

## Context

The project already has the foundations this change builds on: async SQLModel persistence with `UnitOfWork`/`BaseRepository` and soft-delete reads (`persistence` spec), versioned FastAPI routing with RFC 7807 errors (`http-api` spec), JWT auth + DB-backed role checks (`rbac` spec), and a React app shell with role-protected routes and a `/gestion/categorias` placeholder (`navigation`/`route-guards`). See `proposal.md` for motivation and `specs/categorias/spec.md` for the behavioral contract.

Current gaps (observed): `backend/app/modules/categorias/` contains only `__init__.py`, there is no category model/migration/router, and the frontend has no categories management UI (router maps `/gestion/categorias` to a placeholder).

## Goals / Non-Goals

**Goals:**
- Deliver a `categorias` backend module consistent with existing module patterns (`model/schemas/repository/service/router`) and UoW ownership.
- Provide a public nested category tree (`GET /api/v1/categorias`) resolved by a PostgreSQL recursive CTE, excluding soft-deleted rows.
- Provide `STOCK`/`ADMIN`-protected create/update/delete flows with integrity rules (same-level name uniqueness, no self-parent, no cycles, safe delete).
- Add a `/gestion/categorias` management screen and a reusable hierarchical category selector for later catalog work (change `08`).

**Non-Goals:**
- Product-category association, product filtering by category, or any product-model changes (change `08`).
- Category reordering, slugs, icons, pagination of the tree, or bulk import.
- Hard delete or audit-history UI beyond soft-delete behavior.

## Decisions

### 1. Data model: self-referential `categorias` table with soft delete
- **Decision:** Add a `Categoria` SQLModel table (`categorias`) with `id` (PK), `nombre` (text, required), `padre_id` (nullable FK to `categorias.id`), and timestamp/`deleted_at` fields consistent with existing soft-deleted entities. Enforce `padre_id != id` with a CHECK constraint; enforce same-level name uniqueness for active rows with a unique constraint/index strategy that treats root siblings (`padre_id IS NULL`) as the same level.
- **Rationale:** Matches CHANGES/US-007-009 and the existing soft-delete convention (`BaseRepository` already excludes `deleted_at`).
- **Alternatives considered:** materialized path / closure table (more machinery than needed for this slice); app-only uniqueness (race-prone).

### 2. Tree read via PostgreSQL recursive CTE
- **Decision:** Build the full tree in the service/repository using a recursive CTE that starts from active root nodes and walks active children, then assemble nested nodes in Python. The public endpoint returns the nested structure (no pagination).
- **Rationale:** CHANGES requires a recursive CTE; tree is small and must include the full hierarchy (US-008). Python assembly keeps the response shape explicit and testable.
- **Alternatives considered:** N+1 per node (simple but wasteful); adjacency-list-only iterative queries (more round trips).

### 3. Integrity validation in service, backed by DB constraints
- **Decision:** Validate in the service layer: name required/normalized (existing text sanitization rules apply), parent exists and is active, no self-parent, no cycle (walk ancestors / CTE check against the candidate's descendant set), and same-level duplicate guard. Rely on DB constraints as the final guard for races (self-parent CHECK, FK, uniqueness).
- **Rationale:** Service-layer checks produce clear RFC 7807 validation/conflict errors; DB constraints protect atomicity under concurrency (aligns with `persistence` spec).
- **Alternatives considered:** DB-only errors (leaky/opaque); trigger-based cycle prevention (more complex to migrate/maintain).

### 4. Deletion guard with explicit product-association seam
- **Decision:** `DELETE` soft-deletes only when the category has no active children. It also MUST block when active associated products exist (per spec). Because change `08` introduces the product-category relation, the delete path will include a dedicated "has active associated products" check isolated in the category repository/service; until the association table exists there are no product associations to block, and change `08` will wire the real association check/query against its pivot when it lands.
- **Rationale:** Keeps the contract explicit now without inventing product schema that belongs to `08`. The seam makes the `08` integration a localized change.
- **Alternatives considered:** add a placeholder pivot table now (scope leak into `08`); skip the guard (violates US-010/spec).

### 5. API shape and authorization
- **Decision:** Mount a `categorias` router under `/api/v1`.
  - `GET /categorias` -> public, returns nested tree.
  - `POST /categorias` -> `require_role(["STOCK","ADMIN"])`.
  - `PUT /categorias/{id}` -> `require_role(["STOCK","ADMIN"])`.
  - `DELETE /categorias/{id}` -> `require_role(["STOCK","ADMIN"])` (soft delete).
  Errors use existing handlers (`InputValidationError`/`NotFoundError`/`ConflictError` -> RFC 7807). Writes go through `UnitOfWork` (no service commits).
- **Rationale:** Matches CHANGES stories and existing auth/http-api/rbac/persistence patterns.
- **Alternatives considered:** `/admin/categorias` path (unnecessary; role guard is sufficient and `/api/v1` is the business prefix).

### 6. Frontend: management page + reusable selector
- **Decision:** Add a categories management feature/page rendered at `/gestion/categorias` (replacing the placeholder route for that path) using the existing app shell/guards and API client. The page shows the tree and create/edit/delete actions. Extract a reusable hierarchical selector component (indented/tree options, accepts categories tree) under shared/feature-appropriate UI for reuse by product forms in change `08`.
- **Rationale:** Route/guard/nav entry already exist; only the page content is missing. A selector now avoids rework in `08`.
- **Alternatives considered:** keep placeholder and defer UI (misses US/CHANGES scope); build selector inside product form later (duplication).

## Risks / Trade-offs

- [Same-level uniqueness with NULL parent] SQL uniqueness treats NULLs specially across engines -> Mitigation: use a DB-appropriate uniqueness strategy for `(lower(nombre), padre_id)`/root case and cover with tests.
- [Cycle detection correctness] naive checks can miss deep cycles -> Mitigation: ancestor/descendant walk via CTE or bounded traversal with explicit self/descendant checks; reject on first cycle.
- [Product-association guard depends on change `08`] deleting a category could be under-constrained before `08` lands -> Mitigation: isolate the check; `08` wires the real pivot query and adds/extends tests. Document the contract in tasks.
- [Tree size growth] full-tree response grows with categories -> Mitigation: acceptable for this domain; no pagination required by spec/US.

## Migration Plan

1. Add Alembic migration creating `categorias` (PK, `nombre`, `padre_id` FK self-ref, timestamps, `deleted_at`, CHECK non-self-parent, uniqueness/indexes for tree lookup).
2. Deploy backend (migration runs forward) then frontend. Rollback: revert frontend route to placeholder and run `alembic downgrade -1` for the category migration (reversible per persistence spec) if no dependent FK (notably `08` pivot) exists.
3. No data backfill required.

## Open Questions

- None blocking. The "active associated products" guard is contractually required; its concrete query is owned by change `08` when the pivot table is introduced (recorded as an integration task note, not a spec ambiguity).
