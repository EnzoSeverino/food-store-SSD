# Design

## Context

See `proposal.md` for motivation and `specs/metricas/spec.md` for the observable contracts. Current state that shapes this design:

- `backend/app/modules/pedidos/model.py` defines `Pedido` (`id` BIGINT, `usuario_id`, `estado_codigo` FK `estados_pedido`, `forma_pago_codigo`, `direccion_snapshot`, `notas`, `costo_envio`, `total` Numeric(10,2), `created_at`/`updated_at` timezone-aware) and `DetallePedido` (`pedido_id` FK CASCADE, `producto_id` FK RESTRICT, `nombre_snapshot`, `precio_snapshot` Numeric(10,2), `cantidad`, `personalizacion`, `nota`). Indexes exist on `pedidos(estado_codigo)`, `pedidos(created_at)` and `detalles_pedido(pedido_id)`.
- `EstadoPedido` is seeded by `app/db/seed.py` with `PENDIENTE` (orden 1), `CONFIRMADO` (2), `EN_PREP` (3), `EN_CAMINO` (4), `ENTREGADO` (5, terminal), `CANCELADO` (6, terminal). Order creation (`pedidos/service.py`) stores snapshot prices and a stored `total`; state changes never alter those monetary values.
- `Producto` uses soft delete (`deleted_at`) and `nombre`; the FK from `DetallePedido.producto_id` is `RESTRICT`, so the product row always exists for an ordered line. `Usuario` uses soft delete (`deleted_at`) and has `activo` and `created_at`.
- `app/core/uow.py` exposes repositories per `UnitOfWork`; `app/shared/dependencies.py` provides `require_role([...])` resolving roles from the database on every request (`401` without a valid token, `403` insufficient role). `app/shared/handlers.py` renders `AppError` and FastAPI `RequestValidationError` as RFC 7807 `application/problem+json`, with FastAPI validation mapped to `400` and `errors` entries (`query.<name>` prefixes). `app/main.py` mounts routers under `/api/v1`.
- `app/modules/pedidos/schemas.py` provides `money`/`serialize_money` (Decimal quantized to 2 decimals, returned as float) used across order responses.
- Frontend: `shared/config/navigation.ts` already declares Métricas (`/admin/metricas`, `ADMIN`) and `homePathForRoles` sends `ADMIN` there. `app/router.tsx` groups `/admin/metricas` inside the `RequireRole(['ADMIN'])` group but falls through to `PlaceholderPage` in `routeElement`. `recharts` `^3.11.3` is already a dependency. `shared/lib/format-price.ts` (`formatPrice`, es-AR ARS) and `shared/lib/order-status.ts` (`ESTADO_LABELS`) exist. FSD layout is `features/<name>/model|ui` + `pages/<name>/ui`, shared API clients in `shared/api/*` re-exported from `shared/api/index.ts`; error text comes from `errorMessageFor`. Tests use pytest with `TEST_DATABASE_URL` and Vitest + Testing Library with mocked `@/shared/api`.

## Goals / Non-Goals

**Goals:**

- New `ADMIN`-only, read-only metrics API over existing tables, no schema change and no new dependency.
- One consistent sales definition and UTC date-range semantics across the four endpoints; deterministic ordering and serialization.
- `recharts` dashboard replacing the `/admin/metricas` placeholder with KPIs, filters and accessible chart data.
- Testable contracts for aggregation, validation, authorization and UI states.

**Non-Goals:**

- New tables, migrations, indexes, materialized views or caching layers.
- Exporting reports, financial reconciliation or changing order FSM/creation/payment behavior.
- Pagination of metric points or zero-filling missing periods (deferred unless needed).
- Changing navigation entries, route guards or the `navigation`/`route-guards` specs.

## Decisions

### 1. Backend module layout and routing

- Add `backend/app/modules/metricas/` with `schemas.py`, `repository.py`, `service.py`, `router.py` (no model, no migration).
- `router.py` uses `APIRouter(prefix="/admin/metricas", tags=["metricas"])` and each route declares `dependencies=[Depends(require_role(["ADMIN"]))]` (same pattern as `admin/router.py`):
  - `GET /resumen`
  - `GET /ventas`
  - `GET /productos-top`
  - `GET /pedidos-por-estado`
- Register `MetricasRepository` as `self.metricas` in `UnitOfWork.__aenter__` (`app/core/uow.py`) and mount the router under `/api/v1` in `app/main.py`.
- Rationale: a cohesive, model-less read module keeps the admin users module untouched and matches the per-domain module layout (`pedidos`, `pagos`, `productos`). Alternative: add endpoints to `modules/admin` — rejected because that module already owns user administration and its repository/service; metrics aggregate across orders/products/users.

### 2. UTC date range and sales definition

- Shared helper in the repository/service converts `desde: date | None` / `hasta: date | None` into an aware-UTC half-open interval on `Pedido.created_at`:
  - start = `datetime.combine(desde, time.min, tzinfo=timezone.utc)` when `desde` is set;
  - end_exclusive = `datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=timezone.utc)` when `hasta` is set.
- Every aggregate filters with `Pedido.estado_codigo != "CANCELADO"` (constant `ESTADO_CANCELADO = "CANCELADO"`), matching the roadmap rule "solo cuentan pedidos en estados que representan venta real (excluye CANCELADO)". `PENDIENTE` counts; only `CANCELADO` is excluded from amounts, counts, rankings and the state distribution.
- `desde > hasta` is validated in the service and raises `InputValidationError("Invalid date range.", errors=[{"field": "hasta", "message": "Start date must be on or before end date."}])` → `400`, mirroring `listar_pedidos`.
- `usuarios_registrados` uses the same converted interval on `Usuario.created_at`, counts `Usuario.deleted_at IS NULL` regardless of `activo`, and is unbounded when no dates are sent.
- Rationale: date params are pure calendar dates, matching the `pedidos` list contract; a half-open UTC interval avoids off-by-one/second-precision errors at the upper boundary. Alternative: timestamp query params — rejected because the spec and US use dates and the frontend has date inputs.

### 3. Aggregation queries (`MetricasRepository`)

All monetary aggregates are `Decimal` from `SUM(Numeric)`; service/schema quantizes with `money` and serializes with `serialize_money`. Responses use `BaseSchema` with `field_serializer` for money fields; `date` fields serialize to `YYYY-MM-DD`.

- **Summary** (`resumen`, optionally period-filtered):
  - Orders aggregate: `SELECT COALESCE(SUM(Pedido.total), 0), COUNT(Pedido.id) FROM pedidos WHERE <conditions>` → `total_ventas`, `cantidad_pedidos`.
  - Users count: `SELECT COUNT(Usuario.id) FROM usuarios WHERE deleted_at IS NULL [AND created_at >= start AND created_at < end_exclusive]`.
  - `pedidos_por_estado`: reuses the state-distribution query.
  - `productos_top`: reuses the ranking query with `top=5`.
- **Sales evolution** (`ventas`):
  - Query param `granularidad: Literal["dia", "semana", "mes"] = Query(default="dia")`; unknown values fail FastAPI validation → `400` with a `query.granularidad` error.
  - SQL bucket expression: `func.date_trunc(unit, func.timezone("UTC", Pedido.created_at))` where unit maps `dia -> "day"`, `semana -> "week"`, `mes -> "month"`. `timezone('UTC', timestamptz)` returns a naive UTC timestamp, so truncation is independent of the PostgreSQL session timezone; week buckets start Monday and month buckets start on day 1.
  - `SELECT bucket, SUM(Pedido.total), COUNT(Pedido.id) FROM pedidos WHERE <conditions> GROUP BY bucket ORDER BY bucket ASC`. Rows are converted to `MetricVentaPunto(periodo=bucket.date(), monto_total=..., cantidad_pedidos=...)`. Empty result → `puntos: []`; periods with no counted orders are not synthesized.
- **Top products** (`productos-top`):
  - Query params `top: int = Query(10, ge=1, le=100)`; bounds/type violations → `400` query field error.
  - `SELECT DetallePedido.producto_id, Producto.nombre, SUM(DetallePedido.cantidad), SUM(DetallePedido.precio_snapshot * DetallePedido.cantidad) FROM detalles_pedido JOIN pedidos ON pedidos.id = detalles_pedido.pedido_id JOIN productos ON productos.id = detalles_pedido.producto_id WHERE <conditions> GROUP BY DetallePedido.producto_id, Producto.nombre ORDER BY cantidad_vendida DESC, ingreso_total DESC, DetallePedido.producto_id ASC LIMIT :top`.
  - Name comes from the current `Producto.nombre` (including soft-deleted products, which still have a row); revenue uses the order-line snapshot price so later price changes do not alter history. Grouping by `producto_id` keeps a product as one ranking row even if its snapshot name changed across orders.
  - Response: `MetricProductosTopResponse(top, desde, hasta, items)` where `items` are `MetricProductoTop(producto_id, nombre, cantidad_vendida, ingreso_total)`.
- **Orders by state** (`pedidos-por-estado`):
  - Fetch `EstadoPedido.codigo` ordered by `EstadoPedido.orden` excluding `CANCELADO`; fetch grouped counts (`Pedido.estado_codigo`, `COUNT(Pedido.id)`) under the same period/cancellation conditions; merge in Python so every non-cancelled state appears in state order with `cantidad` (0 when absent). `total` is the sum of counts.
  - Response: `MetricPedidosPorEstadoResponse(desde, hasta, total, items=[MetricEstadoItem(estado_codigo, cantidad)])`.
- **Summary schema** `MetricResumen`: `desde`, `hasta` (`date | None`), `total_ventas`, `cantidad_pedidos`, `usuarios_registrados`, `pedidos_por_estado: list[MetricEstadoItem]`, `productos_top: list[MetricProductoTop]`.

### 4. Validation and error contract

- Optional query params use `date | None = Query(default=None)` and typed literals/bounded ints, so malformed dates, unknown granularity, non-integer/out-of-range `top` are rejected by FastAPI and rendered by the existing `request_validation_error_handler` as `400` `application/problem+json` with `errors` entries (`query.desde`, `query.granularidad`, `query.top`, ...).
- Inverted ranges raise `InputValidationError` in the service before any repository call.
- Auth is entirely from `require_role(["ADMIN"])`; no new auth code. `ADMIN` home already points to `/admin/metricas`, so this endpoint set is directly reachable for admins.
- Rationale: reuses the established error envelope and validation pipeline (`app/shared/schemas.py`, `handlers.py`).

### 5. Frontend API client and feature

- `frontend/src/shared/api/metricas.ts` (exported from `shared/api/index.ts`):
  - Types: `MetricGranularidad = 'dia' | 'semana' | 'mes'`, `MetricRangeParams { desde?: string; hasta?: string }`, `MetricVentasParams extends MetricRangeParams { granularidad?: MetricGranularidad }`, `MetricProductosTopParams extends MetricRangeParams { top?: number }`, `MetricProductoTop`, `MetricEstadoItem`, `MetricResumen`, `MetricVentaPunto`, `MetricVentasResponse`, `MetricProductosTopResponse`, `MetricPedidosPorEstadoResponse`.
  - Params builder includes only defined values (same style as `usuarios-admin.ts`). Functions: `getMetricasResumen`, `getMetricasVentas`, `getMetricasProductosTop`, `getMetricasPedidosPorEstado` hitting `/admin/metricas/resumen`, `/admin/metricas/ventas`, `/admin/metricas/productos-top`, `/admin/metricas/pedidos-por-estado`.
- `frontend/src/features/metrics-dashboard/`:
  - `model/use-metrics.ts`: query keys under `['admin', 'metricas', ...]` (`resumen`, `ventas`, `productos-top`, `pedidos-por-estado` plus params); hooks wrap `useQuery` with `placeholderData: keepPreviousData` and accept an optional `enabled` flag. `METRICAS_QUERY_KEY = ['admin', 'metricas']` shared prefix.
  - `model/format.ts`: `defaultDateRange(now = new Date())` returns `{ desde, hasta }` for the last 30 UTC days (dates formatted `YYYY-MM-DD` from UTC); `isValidMetricRange(desde, hasta)` compares both when present; `formatMetricDate(value)` and currency/count helpers (reusing `formatPrice` from `shared/lib`). Local to the feature per FSD.
  - `model/errors.ts`: `mapMetricError(error)` using `errorMessageFor(toApiError(error))` (via `isApiError`) and mapping `400` field errors (`query.*`) if needed; unexpected fallback message.
  - `ui/KpiCards.tsx`: accessible cards/definition list for "Ventas del período" (`formatPrice(total_ventas)`), "Pedidos" (`cantidad_pedidos`), "Usuarios registrados" (`usuarios_registrados`).
  - `ui/SalesEvolutionChart.tsx`: recharts `ResponsiveContainer` + `LineChart` over `puntos`; `XAxis dataKey="periodo"`, two `YAxis` ids (`monto`, `cantidad`), `Tooltip`, `Legend`, `Line dataKey="monto_total" name="Monto total"` and `Line dataKey="cantidad_pedidos" name="Cantidad de pedidos"`. Renders an accessible table (visually hidden or caption-labeled) with period, amount and order count so values are testable and available to assistive tech.
  - `ui/TopProductsChart.tsx`: `BarChart` over `items` with `Bar dataKey="cantidad_vendida"` and product names on the axis, plus an accessible list/table with name, `cantidad_vendida` and `formatPrice(ingreso_total)`.
  - `ui/OrderStatusChart.tsx`: `PieChart` + `Pie` over items mapped to `{ name: ESTADO_LABELS[estado_codigo], value: cantidad }` (`shared/lib/order-status`), `Cell`s, `Tooltip`, `Legend`, plus an accessible list of state label and count.
  - `index.ts` exports the hooks and components.
- `frontend/src/pages/admin-metricas/ui/AdminMetricasPage.tsx`:
  - State: `desde`/`hasta` initialized from `defaultDateRange()`, `granularidad` default `'dia'`, `top` fixed at 10 for the ranking chart (constant `TOP_PRODUCTS = 10`).
  - Builds params from state; when both dates are present and `desde > hasta`, shows a `role="alert"` validation message and passes `enabled: false` to all metric hooks (no API calls). Changing any input changes the query keys and refetches automatically.
  - Calls the four hooks in parallel: `resumen` (KPIs), `ventas` (line chart), `productos-top` with `top=10` (bar chart), `pedidos-por-estado` (pie chart). Query count is small and avoids coupling chart shapes to summary limits.
  - Loading: `role="status"` text / `Skeleton` while any query is loading. Error: `role="alert"` with `mapMetricError` message. Empty: explicit messages when `puntos`, `items`, or state counts are all zero. Chart cards each show their own heading so users see which data is missing.
- `frontend/src/app/router.tsx`: add `if (item.path === '/admin/metricas') return <AdminMetricasPage />` to `routeElement`; the existing navigation item and `RequireRole(['ADMIN'])` group already enforce access. Update `router.test.tsx` (the existing test that expects the ADMIN placeholder at `/admin/metricas`) to expect the dashboard and assert non-`ADMIN` roles see the 403 page.
- Rationale: mirrors `features/users-admin` + `pages/admin-usuarios`, keeps charts presentational and data fetching in TanStack Query; accessible tables/lists make recharts testable in jsdom where `ResponsiveContainer` has no layout.

### 6. Testing strategy

- Backend `backend/tests/modules/metricas/`:
  - `conftest.py` mirroring `tests/modules/admin/conftest.py` and `tests/modules/pedidos/conftest.py` fixtures: `METRICAS_BASE = "/api/v1/admin/metricas"`, ASGI client, `auth_headers`, and seeding helpers for users/products/orders/lines with explicit `created_at`, state, total and snapshot prices (`seed_catalogs` from pedidos conftest style).
  - Auth tests: `401` without token, `403` for `CLIENT`/`STOCK`/`PEDIDOS`, `200` for `ADMIN` on all four paths; OpenAPI registers the paths.
  - Range tests: inclusive UTC boundaries around midnight, omitted range, inverted range `400` with `hasta` field error, malformed date `400`.
  - Sales rule tests: `CANCELADO` excluded everywhere; `PENDIENTE` and other non-cancelled states included.
  - Summary tests: totals, order count, registered users filtered by range and excluding soft-deleted users, state list with zero counts, top five products.
  - Sales evolution tests: daily/weekly/monthly UTC bucketing (week starts Monday), summed amount/count ordering ascending, empty `puntos`, invalid granularity `400`.
  - Top products tests: ordering by quantity then revenue then product id, `top` limit, snapshot revenue after product price change, current product name incl. soft-deleted product, invalid `top` `400`, empty items.
  - Distribution tests: all five non-cancelled states in `orden` order including zeros, `total` equals sum, cancelled excluded.
- Frontend:
  - `shared/api/metricas.test.ts`: paths, query string construction (only defined params), response typing, exports in `index.ts`.
  - `features/metrics-dashboard/model/*.test.(ts|tsx)`: query keys, param building, `defaultDateRange`/`isValidMetricRange`, error mapping; hook tests with mocked API and QueryClient wrapper.
  - Component/page tests with mocked `@/shared/api` functions: KPIs render, default last-30-days range and `dia` granularity are requested, changing dates/granularity re-queries with new params, inverted range shows alert and sends no metric request, loading/error/empty states, chart values present in accessible tables/lists.
  - `app/router.test.tsx`: `ADMIN` sees the dashboard heading/data at `/admin/metricas` (not the placeholder); `CLIENT`/`STOCK`/`PEDIDOS` see the 403 page.
- Commands: `pytest` with `TEST_DATABASE_URL`, confirm `alembic heads` unchanged; `npm test`, `npm run typecheck`, `npm run build`; `openspec validate 16-metrics-dashboard --strict`.

## Risks / Trade-offs

- [PostgreSQL session timezone could shift `DATE_TRUNC` buckets] → truncate `timezone('UTC', Pedido.created_at)` and test orders around UTC midnight/day boundaries.
- [Sales include `PENDIENTE`] → deliberate per roadmap ("estados que representan venta real (excluye CANCELADO)"); if business later requires only confirmed states, change the single constant/condition and its tests.
- [Historic product renamed or soft-deleted] → ranking groups by `producto_id`, joins the surviving row (FK `RESTRICT`) and reports its current name; revenue stays based on `precio_snapshot`.
- [Large unbounded date ranges produce many buckets/rows and four aggregate queries per dashboard refresh] → acceptable for an admin dashboard on indexed columns; not zero-filling keeps response size proportional to periods with orders. Caching/materialized views are out of scope.
- [Dashboard endpoints are not read in one transaction] → a concurrent order state change can make sections momentarily inconsistent across the four parallel calls; acceptable for analytics and avoids a heavier snapshot transaction.
- [Recharts SVG rendering in jsdom has no real width/ResizeObserver] → assertions target accessible tables/lists and KPI text; components render inside `ResponsiveContainer` with fixed height and tests avoid relying on SVG geometry.
- [Query param validation differences] → rely on FastAPI typed params plus existing handler mapping `RequestValidationError` to `400`; ensure tests assert `errors` fields (`query.*`) rather than `422`.

## Migration Plan

- No Alembic migration or data backfill: metrics are read-only aggregates over existing tables, and the required indexes already exist.
- Deploy backend first (metricas module, `UnitOfWork` registration, router mount), then frontend (API client, feature, page, router branch). Both are additive; existing routes and endpoints are unchanged.
- Rollback: revert the two commits (backend/frontend). No persisted state or schema changes to clean up; the `/admin/metricas` route falls back to the placeholder and the API endpoints disappear.
