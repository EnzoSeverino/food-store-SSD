# Design

## Context

Changes 06 and 07 delivered the protected `categorias` and `ingredientes` modules, the shared `UnitOfWork`/`BaseRepository` patterns, RFC 7807 errors, shared `skip`/`limit` pagination, and the role-guarded shell with placeholder `/`, `/gestion/productos` and `/gestion/stock` pages. See `proposal.md` for motivation and `specs/catalogo-productos/spec.md` plus `specs/stock/spec.md` for observable behavior.

Constraints:
- Follow the existing `router -> service -> repository -> UoW` flow: routers only validate and delegate; services never call `session.commit()`; the UoW owns the transaction.
- Use `/api/v1` routing, Pydantic `BaseSchema` (`extra="forbid"`, sanitized strings), shared `Page` shape (`items`, `total`, `skip`, `limit`), and RFC 7807 errors.
- Preserve soft-delete/audit conventions (`deleted_at`, `created_at`, `updated_at`) and PostgreSQL-specific queries (recursive CTE, partial indexes, `UPDATE ... RETURNING`).
- `CategoriaRepository.has_active_associated_products` is an explicit placeholder left by change 06 for this change to replace.
- Do not implement order-driven stock decrement/restore (change 12) or cart integration (change 10).

## Goals / Non-Goals

**Goals:**
- Deliver the complete product catalog vertical slice (models, migration, API, UI) for US-015 to US-023 and US-064.
- Keep price arithmetic in `NUMERIC(10,2)`/`Decimal` and keep `stock_cantidad >= 0` under concurrent updates.
- Ensure public reads never expose exact stock, unavailable products or soft-deleted products, while managers can see them.
- Replace the category-deletion placeholder so the existing `categorias` safeguard works against real product associations.

**Non-Goals:**
- Cart items, checkout, order snapshots or stock changes from order transitions.
- Image upload/storage; products reference an image URL string only.
- Bulk import/export, product variants, or audit history UI beyond timestamps.
- New navigation entries or guard logic; existing routes/roles are reused.

## Decisions

### 1. Module shape mirrors `categorias`/`ingredientes`
- **Decision:** Add `backend/app/modules/productos/` with `model.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`; register the router in `app.main` and expose `Producto`, `ProductoCategoria`, `ProductoIngrediente` repositories (or a `ProductoRepository`) through `UnitOfWork`.
- **Rationale:** Consistent with existing modules and keeps catalog rules testable in the service layer.
- **Alternatives:** Extend `categorias`/`ingredientes` modules. Rejected because products are their own aggregate with distinct rules and UI.

### 2. Relational model and constraints
- **Decision:** Create three tables in one Alembic revision after `b2c3d4e5f6a7`:
  - `productos`: `id BIGINT PK`, `nombre VARCHAR(150) NOT NULL`, `descripcion TEXT NOT NULL`, `imagen_url VARCHAR(500) NOT NULL`, `precio_base NUMERIC(10,2) NOT NULL`, `stock_cantidad INTEGER NOT NULL DEFAULT 0`, `disponible BOOLEAN NOT NULL DEFAULT true`, audit timestamps, `deleted_at TIMESTAMPTZ NULL`. Add `CHECK (precio_base >= 0)` and `CHECK (stock_cantidad >= 0)`, plus indexes on `deleted_at`, `disponible` and `nombre`.
  - `producto_categorias`: composite PK `(producto_id, categoria_id)`, `producto_id` FK `productos.id` `ON DELETE CASCADE`, `categoria_id` FK `categorias.id` `ON DELETE RESTRICT`, `es_principal BOOLEAN NOT NULL DEFAULT false`, audit timestamps; partial unique index on `(producto_id)` where `es_principal = true`; index on `categoria_id`.
  - `producto_ingredientes`: composite PK `(producto_id, ingrediente_id)`, `producto_id` FK `productos.id` `ON DELETE CASCADE`, `ingrediente_id` FK `ingredientes.id` `ON DELETE RESTRICT`, `es_removible BOOLEAN NOT NULL DEFAULT true`, audit timestamps; index on `ingrediente_id`.
- **Rationale:** Enforces the RN-CA04/RN-CA05 invariants in the database even under concurrency; the partial unique index guarantees at most one principal category per product.
- **Alternatives:** Application-only checks (rejected: racy); global unique index for principal (rejected: blocks multiple products). The DB floor on price is `>= 0` per the ERD while the service requires `> 0` on create/update per US-020.
- **Migration:** A single reversible migration creates the three tables, constraints and indexes; downgrade drops them in reverse order. No existing rows are migrated.

### 3. Optional authentication for public reads
- **Decision:** Add `get_optional_current_user` to `app/shared/dependencies.py` using the existing `HTTPBearer(auto_error=False)`. Missing or invalid credentials resolve to `None` (anonymous); valid credentials resolve to the `AuthenticatedUser` with current DB roles. `GET /productos` and `GET /productos/{id}` use it; `STOCK`/`ADMIN` actors get management visibility and fields.
- **Rationale:** A stale or absent token must not break public catalog browsing, while management visibility still requires a valid token whose roles are checked against the database (same rule as `require_role`).
- **Alternatives:** Reuse `get_current_user` and require auth on list/detail (rejected: spec says public); trust roles in JWT (rejected: breaks rbac spec).

### 4. API contract under `/api/v1/productos`
- **Decision:**
  - `GET /productos` (public, optional auth): `skip` (default 0, `>= 0`), `limit` (default 20, `1..100`), `categoria`, `busqueda` (max 100 chars), `precio_min`, `precio_max`, `disponible`, `incluir_eliminados`, `excluir_alergenos`. Returns `{items, total, skip, limit}` ordered by `nombre ASC, id ASC`.
  - `GET /productos/{id}` (public, optional auth, `incluir_eliminados`): returns detail with categories `[{id, nombre, es_principal}]` and ingredients `[{id, nombre, es_alergeno, es_removible}]`.
  - `POST /productos` (`STOCK`/`ADMIN`, `201`): `{nombre, descripcion, imagen_url, precio_base, stock_cantidad=0, disponible=true, categorias=[], ingredientes=[]}`.
  - `PUT /productos/{id}` (`STOCK`/`ADMIN`, `200`): same scalar fields plus optional `disponible`; `stock_cantidad` is rejected as an unknown field; optional `categorias`/`ingredientes` replace associations when present.
  - `DELETE /productos/{id}` (`STOCK`/`ADMIN`, `204`).
  - `PUT /productos/{id}/categorias` and `PUT /productos/{id}/ingredientes` (`STOCK`/`ADMIN`, `200`): replace the full association list in one transaction and return the management detail. Bodies are `{categorias:[{categoria_id, es_principal}]}` and `{ingredientes:[{ingrediente_id, es_removible}]}`.
  - `PATCH /productos/{id}/disponibilidad` (`STOCK`/`ADMIN`, `200`): `{disponible: bool}`.
  - `PATCH /productos/{id}/stock` (`STOCK`/`ADMIN`, `200`): `{cantidad: int, operacion: "incremento" | "absoluto"}` with `operacion` defaulting to `incremento`.
- **Rationale:** Covers every story and the ERD v5 pivot flags in one coherent module. The structured association bodies expose `es_principal`/`es_removible` instead of the shorthand ID arrays in the story notes, which cannot represent those flags. Replacing the whole list with `PUT` is idempotent and avoids per-link endpoints.
- **Alternatives:** Per-item `POST`/`DELETE /productos/{id}/ingredientes/{ing_id}` from the Integrador summary (rejected: more endpoints and does not carry the flags); `page`/`limit` pagination (rejected: project convention is `skip`/`limit` and shared `Page`).

### 5. Response shapes and price serialization
- **Decision:** Define separate public and management response schemas. Public list/detail include `disponible`, `precio_base`, `imagen_url` and a derived boolean `hay_stock` (`stock_cantidad > 0`); they omit `stock_cantidad` entirely. Management list/detail include `stock_cantidad` and `deleted_at`. Request schemas accept `precio_base` as a decimal with `gt=0`, `max_digits=10`, `decimal_places=2`; storage and service arithmetic use `Decimal`, while responses serialize `precio_base` as a JSON number for frontend consumption.
- **Rationale:** US-019 requires stock presence without the exact quantity; the UI needs a numeric price while the database keeps fixed precision.
- **Alternatives:** A single schema with nullable fields (rejected: risks leaking stock); serializing price as string (rejected: cart store uses numbers).

### 6. Query implementation for filters
- **Decision:** Keep list filtering in `ProductoRepository` with parameterized SQLAlchemy constructs:
  - Visibility: public applies `deleted_at IS NULL AND disponible = true` unconditionally; managers apply `deleted_at IS NULL` unless `incluir_eliminados=true`, and apply `disponible` only when provided (omitted means both).
  - `categoria`: first verify the category exists and is active (else `404`), then `EXISTS` against a recursive CTE over active categories rooted at that id and `producto_categorias`.
  - `busqueda`: sanitized term, `%`/`_`/`\` escaped, `ILIKE` with bound parameter and `ESCAPE`.
  - `precio_min`/`precio_max`: inclusive bounds; reject `precio_min > precio_max` with `400`.
  - `excluir_alergenos`: parse comma-separated positive integers (malformed -> `400`); `NOT EXISTS` over `producto_ingredientes` for those ids.
- **Rationale:** Meets the CTE descendant requirement and prevents wildcard/SQL injection while keeping one query path for totals and pages.
- **Alternatives:** Load associations in Python (rejected: N+1 and wrong totals); raw string interpolation (rejected: injection risk).

### 7. Association validation and replacement
- **Decision:** Service helpers validate product existence (active; `404`), duplicate ids (`400`), category existence/active status (`400` with field errors), ingredient active status, and principal rules (at most one `es_principal`; if none and list non-empty, the first becomes principal). For ingredients, an id that is soft-deleted is accepted only when it is already associated with that product. Replacement deletes the product's pivot rows and inserts the validated set inside the same UoW transaction. `POST`/`PUT` product reuse the same helpers when association lists are supplied.
- **Rationale:** Matches `ingredientes` soft-delete semantics (no new associations but historical ones remain) and keeps multi-table writes atomic.
- **Alternatives:** Rejecting all soft-deleted ingredients on save (rejected: would force dropping historical links during unrelated edits); dynamic diff-only updates (rejected: unnecessary complexity at this scale).

### 8. Atomic stock updates
- **Decision:** Implement stock changes with one conditional `UPDATE ... RETURNING` statement in `ProductoRepository`:
  - incremento: `SET stock_cantidad = stock_cantidad + :delta ... WHERE id = :id AND deleted_at IS NULL AND stock_cantidad + :delta >= 0 RETURNING *`.
  - absoluto: `SET stock_cantidad = :cantidad ... WHERE id = :id AND deleted_at IS NULL AND :cantidad >= 0 RETURNING *`.
  If no row is returned, the service checks whether the active product exists: absent/deleted -> `404`; present -> `409` (negative result). Availability uses a normal update on the active product. No service calls `commit()`; the UoW commits at request end. Requests validate integers and `absoluto >= 0` at schema level (`400`).
- **Rationale:** The guard lives in the same statement as the write, so concurrent decrements serialize on the row lock and cannot overdraw; `RETURNING` returns the authoritative new value.
- **Alternatives:** Read-modify-write in Python (rejected: race condition); `SELECT FOR UPDATE` then update (works but unnecessary extra round trip; `UPDATE ... WHERE` is the simpler atomic form required by the roadmap).

### 9. Category deletion safeguard wiring
- **Decision:** Replace `CategoriaRepository.has_active_associated_products` with a query joining `producto_categorias` to `productos` where the product `deleted_at IS NULL`. Soft-deleted products do not block category deletion; unavailable products still do.
- **Rationale:** Implements the existing `categorias` requirement without changing its spec; change 06 left the seam explicitly for this.
- **Alternatives:** Keep placeholder (rejected: violates RN-CA03 once products exist).

### 10. Frontend structure and routes
- **Decision:**
  - `shared/api/productos.ts` exposes typed functions/types for every endpoint and is re-exported from `shared/api/index.ts`.
  - `features/products` holds TanStack Query hooks (`productos` query keys with filters, `keepPreviousData` for lists), mutations that invalidate product queries, and error mapping like `features/ingredients/model/errors.ts`.
  - `pages/home` becomes the public catalog (filters, 300 ms debounced search, category selector from `features/categories`, skeleton grid via `shared/ui` Skeleton, pagination, empty/error states, cards linking to detail).
  - New public route `/productos/:id` renders `pages/producto-detalle` with full detail and highlighted allergen badges; declared directly in `router.tsx` under the shell (not a nav item, like `/perfil`).
  - `pages/gestion-productos` replaces the `/gestion/productos` placeholder: paginated management list with search, `incluir_eliminados` toggle, availability state, create/edit modal (scalar fields plus category/ingredient association editors with principal/removable flags), and delete confirmation.
  - `pages/gestion-stock` replaces `/gestion/stock`: stock table with `stock_cantidad`, increment/absolute adjustment, and availability toggle.
  - `router.tsx` maps these paths in `routeElement`; `navigation.ts` is unchanged because entries and roles already exist.
- **Rationale:** Reuses the established query/client/error/UI patterns and existing guards.
- **Alternatives:** Separate feature for catalog and management (rejected: duplicate hooks/types); detail modal on home (rejected: route gives shareable URLs and simpler state).

## Risks / Trade-offs

- [Decimal serialization drift] → Keep `Decimal`/`NUMERIC(10,2)` for storage and validation, serialize a 2-decimal JSON number for the UI, and test round-trips in backend and frontend tests.
- [Concurrent stock decrements] → Single conditional `UPDATE ... RETURNING`; include a concurrency-focused test or repository test that decrement beyond zero returns no row/`409`.
- [ILIKE wildcard injection through `%`/`_`] → Escape wildcard characters in the search term and always bind parameters.
- [Soft-deleted ingredients in existing associations] → Allow keeping already-associated deleted ids and keep displaying them in management detail; only reject new references.
- [Multiple principal categories] → Enforce in service and with a partial unique index; default first entry to principal when none is marked.
- [Invalid bearer token on public catalog] → Treat as anonymous for reads so browsing still works; management visibility still requires a valid token with current DB roles.
- [Migration downgrade with dependent data] → Downgrade drops only the new tables; ordering of dependent changes means no later change has shipped against them yet.
- [Existing categorias tests assumed no products] → Update/add categorias tests for the real safeguard.

## Migration Plan

1. Add Alembic revision after `b2c3d4e5f6a7` creating `productos`, `producto_categorias` and `producto_ingredientes` with constraints, partial unique index and lookup indexes; verify `alembic upgrade head` and `alembic downgrade -1`.
2. Deploy backend with the `productos` router, UoW wiring and category-deletion query.
3. Deploy frontend catalog, detail, product-management and stock pages using existing guards.
4. Rollback: revert code and run `alembic downgrade -1` to drop the three new tables; no existing tables or data are touched.

## Open Questions

- None blocking. Detail route path `/productos/:id` and the `operacion`/`incluir_eliminados` parameter names are recorded here and reflected in the specs.
