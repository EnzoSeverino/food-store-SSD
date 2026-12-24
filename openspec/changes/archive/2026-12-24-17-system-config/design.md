# Design

## Context

See `proposal.md` for motivation and the delta specs for observable contracts (`specs/configuracion/spec.md`, `specs/pedidos/spec.md`, `specs/pre-checkout/spec.md`). Current state that shapes this design:

- `backend/app/modules/pedidos/service.py` defines `COSTO_ENVIO = Decimal("50.00")` and uses it directly in `crear_pedido` (stored in `Pedido.costo_envio`, added to `total`) and `validar_pedido` (returned and added to `total`). `Pedido.costo_envio` is `Numeric(10, 2)` with DB default `50.00`.
- Existing modules follow the per-domain layout `model.py` / `schemas.py` / `repository.py` / `service.py` / `router.py` (e.g. `admin`, `metricas`, `pagos`). `UnitOfWork` in `app/core/uow.py` exposes typed repositories; services receive `uow` and never commit directly. `app/db/base.py` imports every model for Alembic. `app/main.py` mounts routers under `/api/v1`.
- `User` (`usuarios`) uses soft delete (`deleted_at`) and has `nombre`, `apellido`, `email`; `app/modules/admin/service.py` builds actor display names as `f"{nombre} {apellido}".strip()`.
- `app/shared/dependencies.py` provides `require_role([...])` resolving roles from the database per request (`401`/`403`); `BaseSchema` sets `extra="forbid"` and strips string whitespace; `app/shared/errors.py` has `InputValidationError(message, errors=[...])` rendered as RFC 7807 `400` with `errors` entries by the existing handlers.
- Latest Alembic revision is `f6a7b8c9d0e1` (`create pagos table`). Tests apply migrations once and wipe tables in `DELETE_ORDER` (`backend/tests/conftest.py`); the current list does not include a configuration table.
- Frontend: `shared/config/navigation.ts` already declares `Configuración` (`/admin/configuracion`, `ADMIN`), and `app/router.tsx` groups it under `RequireRole(['ADMIN'])` but `routeElement` falls through to `PlaceholderPage`. Feature layout is `features/<name>/model|ui` plus `pages/<name>/ui`; shared API clients live in `shared/api/*` and are re-exported from `shared/api/index.ts`. Query keys use `['admin', ...]`; errors map through `errorMessageFor(toApiError(error))`. UI copy is in Spanish (rioplatense) as in existing pages.

## Goals / Non-Goals

**Goals:**

- A small, auditable key-value configuration module with a typed key catalog, defaults in code and admin-only GET/PUT endpoints.
- Validation that is identical on server and client for the two value types (`decimal`, `texto`), with atomic all-or-nothing updates.
- Immediate runtime effect without restarts, exercised through `costo_envio` in order creation and pre-checkout.
- An admin configuration page replacing the placeholder with accessible inputs, audit display and focused tests.

**Non-Goals:**

- A full per-key change history table or audit log; only the latest modifier and timestamp per key are stored.
- Database-level check constraints on `valor` (it holds different types); validation lives in the catalog/service.
- Consuming `horario_atencion`, `zona_entrega` or `mensaje_sistema` in storefront screens in this change; they are stored, validated, returned and editable.
- Feature flags, secrets or environment variables (remain in `.env`), and caching layers for configuration.
- Changes to existing order/store specs beyond the shipping cost source.

## Decisions

### 1. Backend module, model and migration

- Add `backend/app/modules/configuracion/` with `model.py`, `catalog.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`.
- `Configuracion(SQLModel, table=True)` in `model.py`, `__tablename__ = "configuracion"`:
  - `clave: str` — `String(50)`, primary key.
  - `valor: str` — `String(255)`, not null.
  - `actualizado_por_id: int | None` — `BigInteger`, FK `usuarios.id` with `ondelete="SET NULL"`, nullable.
  - `actualizado_en: datetime | None` — `DateTime(timezone=True)`, nullable.
- New Alembic revision after `f6a7b8c9d0e1` creates the table, PK constraint and FK (naming convention auto-applied). `downgrade()` drops the table. No default rows are inserted in the migration: defaults belong to the code catalog, and rows exist only for keys an admin has actually updated. That avoids audit timestamps that nobody wrote and avoids test data resets having to re-seed rows.
- Register the model import in `app/db/base.py`, expose `self.configuracion = ConfiguracionRepository(self.session)` in `UnitOfWork.__aenter__`, and mount the router in `app/main.py` under `/api/v1`.
- Rationale: matches the roadmap's key-value table and the project's per-domain module layout. Alternative: typed columns per parameter — rejected because the roadmap specifies a key-value table and new operational parameters should not need a migration.

### 2. Typed key catalog and defaults

- `catalog.py` defines an ordered constant `CONFIG_CATALOG` (mapping keyed by `clave`) with `tipo`, `default`, `descripcion` and limits:

| `clave` | `tipo` | default | rule |
|---------|--------|---------|------|
| `costo_envio` | `decimal` | `50.00` | decimal `0..99999999.99`, at most 2 decimals, normalized to 2 decimals |
| `horario_atencion` | `texto` | `Lunes a domingo de 09:00 a 23:00` | trimmed, 1..200 chars |
| `mensaje_sistema` | `texto` | `Bienvenido a Food Store` | trimmed, 1..200 chars |
| `zona_entrega` | `texto` | `Ciudad Autónoma de Buenos Aires` | trimmed, 1..200 chars |

- Keys are returned ordered by `clave` (which is also the table order above).
- Decimal validation accepts an optional decimal point with 1–2 digits (`^\d+(\.\d{1,2})?$` after trivia), rejects negatives/non-numeric/overflow/three decimals, and normalizes through `Decimal` to `f"{value:.2f}"`. Text validation trims and checks length `1..200`.
- Rationale: a fixed catalog gives predictable validation and UI labels while the table stays generic. Alternative: arbitrary keys with optional typing — rejected because the US names concrete parameters and client-side validation needs known types.

### 3. Read and update contracts

- Schemas (`schemas.py`, all `BaseSchema` with `extra="forbid"`):
  - `ConfiguracionItemUpdate { clave: str(1..50); valor: str(max 255) }`; `ActualizarConfiguracionRequest { items: list[ConfiguracionItemUpdate] = Field(min_length=1) }`.
  - `ConfiguracionItemRead { clave: str; valor: str; tipo: Literal["decimal", "texto"]; actualizado_por_id: int | None; actualizado_por: str | None; actualizado_en: datetime | None }`.
  - `ConfiguracionListResponse { items: list[ConfiguracionItemRead] }`.
- `GET /api/v1/admin/configuracion` (ADMIN only):
  - Repository loads persisted rows; service merges the catalog in `clave` order: missing rows use `default` with null audit fields; a stored value that fails catalog validation is treated as unreadable and resolves to the default while retaining the row's audit metadata.
  - `actualizado_por` resolves `actualizado_por_id` through `uow.usuarios.get_by_id(id, incluir_eliminados=True)`; display is `f"{nombre} {apellido}".strip() or email`, falling back to `f"Usuario {id}"` if the user row is gone. At most four lookups per read.
- `PUT /api/v1/admin/configuracion` (ADMIN only):
  - Validate the whole list before writing: recognized keys, no duplicates, each value per catalog rule. Collect all errors and raise `InputValidationError` once with field paths `items.<index>.clave` / `items.<index>.valor`; unknown request fields and invalid list types already fail at the schema layer. No repository write happens when validation fails.
  - Compare each normalized value against the effective current value; only keys whose normalized value actually changed are written. Unchanged keys keep their prior actor/timestamp.
  - Repository performs the changed writes in one transaction: read current rows (locking existing rows with `FOR UPDATE`), update existing rows and insert missing keys via PostgreSQL upsert (`INSERT ... ON CONFLICT (clave) DO UPDATE`) so concurrent first writes cannot fail on the primary key, setting `actualizado_por_id = actor.id` and `actualizado_en = now(UTC)`. The UoW commits on success or rolls back all changes on any failure.
  - Return the full merged list (same shape as GET) reflecting new values and audit metadata.
- Rationale: partial updates via `items` fit the UI's dirty-key save and keep audit precise. Alternative: full replacement requiring every key — rejected because saving one changed value would rewrite all keys and falsely update audit metadata.

### 4. Immediate effect and shipping cost integration

- `configuracion/service.py` exposes `obtener_costo_envio(uow) -> Decimal`: read effective `costo_envio` via the repository, parse with the catalog rule; if the row is missing or unreadable use `50.00`; return the value quantized with the existing `money()` helper (or `Decimal("0.01")`).
- `pedidos/service.py` removes the hardcoded `COSTO_ENVIO` usage: `crear_pedido` and `validar_pedido` call `obtener_costo_envio(uow)` inside their existing UoW. Creation stores the value in `Pedido.costo_envio` and computes `total = money(subtotal + costo_envio)`; validation returns it and computes `total` the same way. No caching or module-level state is introduced, so the next request observes a saved change. Existing orders are read from stored `costo_envio`/`total` and are never recalculated.
- `Pedido.costo_envio`'s DB default stays `50.00` (no migration on `pedidos`); new orders always set the column explicitly. The default in the catalog is the single source for the fallback value.
- Rationale: reading inside the existing UoW keeps order creation atomic and transaction-consistent. Alternative: a cached settings singleton invalidated on PUT — rejected because it adds state to invalidate and the read is a single indexed primary-key lookup.

### 5. Frontend API client, feature and page

- `frontend/src/shared/api/configuracion.ts` (exported from `shared/api/index.ts`):
  - Types `ConfiguracionTipo = 'decimal' | 'texto'`, `ConfiguracionItem`, `ConfiguracionResponse`, `ActualizarConfiguracionItemPayload`, `ActualizarConfiguracionPayload`.
  - `getConfiguracion()` → `GET /admin/configuracion`; `updateConfiguracion(payload)` → `PUT /admin/configuracion`. Both return typed data via the shared `api` client.
- `frontend/src/features/system-config/`:
  - `model/use-configuracion.ts`: `CONFIGURACION_QUERY_KEY = ['admin', 'configuracion'] as const`; `useConfiguracion()` query; `useUpdateConfiguracion()` mutation that writes the response into the query cache (`setQueryData`) and invalidates the key on success.
  - `model/config-catalog.ts`: Spanish labels and short descriptions for each recognized key plus type fallback for unknown keys (`clave` as label); helpers to read the input mode.
  - `model/validation.ts`: `validateConfigValue(tipo, valor)` mirroring the server rules (decimal regex/range; text trimmed 1..200) returning an error message or `null`; `normalizeConfigValue` (decimal to two decimals / text trim); `buildConfigUpdatePayload(original, drafts)` returning only keys whose normalized value differs, or `null` when empty.
  - `model/errors.ts`: `mapConfigError(error)` using `errorMessageFor(toApiError(error))`, exposing form-level messages and per-field server messages when `400` errors reference `items.<i>.valor`/`items.<i>.clave`.
  - `model/format.ts`: audit text (`actualizado_por` + es-AR formatted `actualizado_en`, or `Sin actualizaciones`); fallback label for null actor.
  - `ui/ConfigField.tsx`: labeled input (`type="number" step="0.01" inputMode="decimal"` for `decimal`, `type="text"` for `texto`) with `aria-describedby` hint/error wiring and audit line.
  - `index.ts` exports hooks, helpers, components and types.
- `frontend/src/pages/admin-configuracion/ui/AdminConfiguracionPage.tsx`:
  - Loads `useConfiguracion`; keeps a `drafts: Record<string, string>` state initialized from `data.items` and resynchronized after successful saves/refetches.
  - Validates on change and on submit; displays per-field error messages; disables save when there are no changed keys, when any draft is invalid, or while saving.
  - Submits only changed keys via `useUpdateConfiguracion`; shows loading status + `Skeleton`, a `role="alert"` load error, a save error alert, and a `role="status"` success message. Each key shows its label, description, current persisted value/audit and input.
  - `index.ts` exports `AdminConfiguracionPage`.
- `frontend/src/app/router.tsx`: add `if (item.path === '/admin/configuracion') return <AdminConfiguracionPage />` in `routeElement`; the existing navigation item and `RequireRole(['ADMIN'])` group keep access control unchanged. Update `router.test.tsx` to assert `ADMIN` sees the config page (not the placeholder) and other roles see the 403 page. Update the `/admin/configuracion` row in `README.md` from placeholder to the implemented page.
- Rationale: mirrors `features/users-admin` + `pages/admin-usuarios` and `features/metrics-dashboard` + `pages/admin-metricas`. Alternative: a generic JSON editor — rejected because the US asks for validation by value type and readable labels.

### 6. Testing strategy

- Backend `backend/tests/modules/configuracion/`:
  - `conftest.py` mirroring `tests/modules/admin/conftest.py` with `CONFIG_BASE = "/api/v1/admin/configuracion"`, ASGI client, auth headers and user seeding helpers (admin actor, non-admin roles, soft-deleted actor).
  - Schema/catalog tests: defaults, ordering, decimal normalization/rejection rules, text trimming/length, extra-field rejection.
  - Repository tests: upsert insert/update, audit fields set, list ordering, missing keys, unreadable stored value handling.
  - Route tests: `GET` defaults with null audit; `PUT` auth (`401`, `403` for `CLIENT`/`STOCK`/`PEDIDOS`, `200` for `ADMIN`); unknown key; duplicate key; invalid decimal cases (negative, three decimals, non-numeric, overflow); invalid text (empty/whitespace/201 chars); empty `items`; unknown field; normalization `"60"` → `"60.00"`; atomic failure persists nothing; multi-key update sets actor/display name/timestamp; unchanged value preserves audit; response includes all catalog keys; invalid stored value resolves to default.
  - Shipping integration tests: with `costo_envio` configured to `75.00`, pre-checkout and order creation use `75.00` (total = subtotal + 75.00); existing order keeps stored cost after a later change; missing/unreadable config falls back to `50.00`. Reuse helpers from `tests/modules/pedidos/conftest.py` for products/address/order creation.
  - Update `backend/tests/conftest.py` `DELETE_ORDER` to delete `configuracion` so config rows never leak between tests (order tests then exercise the `50.00` fallback).
- Frontend:
  - `shared/api/configuracion.test.ts`: paths, methods, request/response payloads and public exports.
  - `features/system-config/model/*.test.ts`: validation rules (decimal/text), normalization, dirty-only payload, error mapping, audit formatting, query keys/hooks with mocked API and QueryClient.
  - `pages/admin-configuracion/ui/AdminConfiguracionPage.test.tsx`: renders all keys with values and audit; invalid input blocks save and sends no request; saving changed keys sends only those items; success updates displayed values/audit; load and save errors show alerts; loading state shows status; `router.test.tsx` covers `ADMIN` access and non-`ADMIN` 403.
- Commands: `pytest` (with `TEST_DATABASE_URL`), `alembic upgrade head` / `alembic downgrade -1` / `alembic upgrade head` on the local or test database, `npm test`, `npm run typecheck`, `npm run build`, and `openspec validate 17-system-config --strict`.

## Risks / Trade-offs

- [Stored `valor` could be invalid if edited directly in the database] → every read validates against the catalog; invalid values resolve to the catalog default for both display and order calculations, so order creation cannot fail on corrupted config.
- [No full configuration history; only the latest modifier per key] → the US audit requirement is satisfied by `actualizado_por_id`/`actualizado_en` per key; a history table would add scope without a consumer. Documented as non-goal.
- [Concurrent admins updating the same key] → last write wins; row locking and upsert prevent duplicate-key failures and mixed batches. Optimistic versioning is unnecessary for a low-traffic low-priority admin panel.
- [Client and server duplicate decimal/text rules] → keep the rule set tiny and cover both with tests; the server always re-validates regardless of client checks.
- [Existing order tests assume `50.00` and global table cleanup deletes config rows] → fallback default `50.00` keeps existing tests passing; adding `configuracion` to `DELETE_ORDER` guarantees isolation, and config-specific tests insert overrides through the API or repository.
- [Text settings are not consumed elsewhere yet] → the change fulfills US-060 by storing, validating, auditing and exposing them; wiring them into storefront behavior stays out of scope and can be added later without a schema change.
- [Changing `costo_envio` mid-checkout could surprise a client] → pre-checkout validation returns the current cost and order creation stores the cost actually charged; existing price-drift rules still apply to products and the order response always reports the applied `costo_envio`.

## Migration Plan

- Add one Alembic revision after `f6a7b8c9d0e1` creating `configuracion` (columns, PK, FK to `usuarios` with `ON DELETE SET NULL`); `downgrade()` drops the table. No backfill or seed rows: defaults resolve from the catalog, and existing `pedidos` rows are untouched.
- Deploy backend first (module, UoW registration, router mount, `pedidos/service.py` reading configured cost), then frontend (API client, feature, page, router branch). Until an admin saves a value, `costo_envio` resolves to the default `50.00`, so behavior is unchanged.
- Rollback: run `alembic downgrade -1` and revert the commits. Existing orders keep their stored snapshots; removing the `/admin/configuracion` route branch returns the route to the placeholder.
