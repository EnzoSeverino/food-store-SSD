# Proposal

## Why

Admins can manage users, orders and catalog, but they have no way to inspect business performance (US-056 to US-059). The `/admin/metricas` route currently renders a placeholder and the backend has no aggregation API over the existing orders, order lines and users tables. This change adds the metrics capability so admins can see sales, order distribution, user registrations and top products over a selectable period.

## What Changes

- Add the `metricas` capability with four `ADMIN`-only, read-only endpoints under `/api/v1/admin/metricas`, all accepting an optional inclusive UTC `desde`/`hasta` date range:
  - `GET /api/v1/admin/metricas/resumen`: period sales total, counted order count, registered users, orders by state and top products.
  - `GET /api/v1/admin/metricas/ventas`: sales evolution grouped with `DATE_TRUNC` by `granularidad` (`dia`, `semana`, `mes`), returning total amount and order count per period.
  - `GET /api/v1/admin/metricas/productos-top`: ranking of the top `top` products by quantity sold, with total revenue generated.
  - `GET /api/v1/admin/metricas/pedidos-por-estado`: distribution of orders across the order states.
- Apply the sales definition from the roadmap: every aggregate counts only orders that are not `CANCELADO`; `desde`/`hasta` filter on `pedidos.created_at` and an inverted range returns `400`. No writes, no new tables and no Alembic migration.
- Replace the `/admin/metricas` placeholder with an admin dashboard: KPI cards, a period selector (date range) and granularity selector, recharts `LineChart` for sales evolution, `BarChart` for the product ranking and `PieChart` for order-state distribution, with loading, error and empty states.
- Add backend and frontend tests and update the README endpoints/routes documentation.

## Capabilities

### New Capabilities

- `metricas`: admin metrics API (summary, sales evolution, top products, orders by state) with `ADMIN`-only access, optional inclusive date range filtering, the non-cancelled sales rule, deterministic ordering and validation, plus the admin metrics dashboard UI with KPIs, charts and period controls.

### Modified Capabilities

None. The existing `/admin/metricas` route reservation, `ADMIN`-only navigation and guard behavior are already specified in `navigation` and `route-guards`; no requirement changes there.

## Impact

- **Backend**: new `app/modules/metricas/` module (router, schemas, repository, service), `MetricasRepository` registered in `UnitOfWork`, router mounted under `/api/v1` in `app/main.py`. No migration, no new dependency; reads existing `pedidos`, `detalles_pedido`, `estados_pedido`, `productos` and `usuarios` tables through the existing `UnitOfWork`.
- **APIs**: new `GET /api/v1/admin/metricas/resumen`, `/ventas`, `/productos-top`, `/pedidos-por-estado`; `401` without a valid token, `403` for non-`ADMIN` roles, `400` for invalid query parameters.
- **Frontend**: new metrics API client in `shared/api/metricas.ts`, new `features/metrics-dashboard` feature (query hooks, formatters, KPI cards and chart components) and new `pages/admin-metricas` page replacing the `/admin/metricas` placeholder branch in `app/router.tsx`. Uses the already-installed `recharts` dependency.
- **Data/schema**: no schema change; all metrics are read-only aggregates over snapshots and stored order totals.
- **Out of scope**: report export, financial reconciliation, new order states, caching/materialized views, changes to order creation, FSM, payments or user administration.
