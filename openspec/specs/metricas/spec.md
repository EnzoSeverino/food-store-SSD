# metricas Specification

## Purpose

Provides `ADMIN`-only business metrics over existing orders, order lines and users, plus the admin dashboard that visualizes sales, order distribution, registrations and top products with period filtering.

## Requirements

### Requirement: Metrics endpoints authorization

All `/api/v1/admin/metricas` endpoints SHALL require a valid Bearer access token and the `ADMIN` role resolved from current database assignments. Missing or invalid authentication MUST respond `401`; authenticated `CLIENT`, `STOCK` or `PEDIDOS` users MUST respond `403`; an authenticated `ADMIN` MUST be authorized.

#### Scenario: Request without token

- **WHEN** a request without a valid access token calls any metrics endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Non-admin role denied

- **GIVEN** authenticated users holding `CLIENT`, `STOCK` or `PEDIDOS` roles
- **WHEN** any of them calls any metrics endpoint
- **THEN** the system responds `403` and returns no metric data

#### Scenario: Admin authorized

- **GIVEN** an authenticated user with the `ADMIN` role
- **WHEN** the user calls any metrics endpoint
- **THEN** the request is authorized and responds `200`

### Requirement: Metrics date range filter

Every metrics endpoint SHALL accept optional `desde` and `hasta` ISO dates (`YYYY-MM-DD`) and filter orders/users by `created_at` inclusively in the configured business timezone (`BUSINESS_TIMEZONE`, default `America/Argentina/Buenos_Aires`) from the start of `desde` through the end of `hasta`. Omitted bounds MUST be unbounded, malformed dates or `desde > hasta` MUST respond `400` with field errors, and a rejected range MUST return no metric data.

#### Scenario: Inclusive business timezone boundaries

- **GIVEN** orders created just before and after the `America/Argentina/Buenos_Aires` boundaries of `desde` and `hasta`
- **WHEN** a metrics endpoint is requested with those dates
- **THEN** orders created on both local boundary dates are counted and orders outside the range are excluded

#### Scenario: Omitted range is unbounded

- **WHEN** a metrics endpoint is requested without `desde` or `hasta`
- **THEN** all non-cancelled orders are considered, regardless of creation date

#### Scenario: Inverted range rejected

- **WHEN** `desde` is later than `hasta`
- **THEN** the system responds `400` with a field error and returns no metric data

#### Scenario: Malformed date rejected

- **WHEN** `desde` or `hasta` is not a valid `YYYY-MM-DD` date
- **THEN** the system responds `400` with a field error and returns no metric data

### Requirement: Confirmed sales metric excludes pending and cancelled orders

Confirmed sales aggregates (`total_ventas`, `cantidad_pedidos`, `/ventas` evolution, and `/productos-top` ranking) SHALL count only orders in confirmed states (`CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`). Orders in `PENDIENTE` MUST be excluded from confirmed sales totals and reported separately via `pendientes_cantidad` and `pendientes_monto` in `/resumen` (and remain visible in `pedidos_por_estado`). `CANCELADO` orders MUST be excluded from all metrics.

#### Scenario: Cancelled order excluded from sales

- **GIVEN** a period containing one `ENTREGADO` order and one `CANCELADO` order
- **WHEN** an `ADMIN` requests any metrics endpoint
- **THEN** the cancelled order contributes no amount, quantity or count to the result

#### Scenario: Pending order reported separately from confirmed sales

- **GIVEN** a period containing only a `PENDIENTE` order
- **WHEN** an `ADMIN` requests `/resumen`, `/ventas` or `/productos-top`
- **THEN** confirmed sales totals (`total_ventas`, `cantidad_pedidos`, `puntos`, `items`) exclude it, while `/resumen` reports it in `pendientes_cantidad` and `pendientes_monto` and `pedidos_por_estado` includes its count under `PENDIENTE`

### Requirement: Metrics summary endpoint

`GET /api/v1/admin/metricas/resumen` SHALL return `desde`, `hasta`, `total_ventas` (sum of confirmed order totals, two decimals), `cantidad_pedidos` (confirmed orders), `pendientes_cantidad` (pending orders in range), `pendientes_monto` (sum of pending order totals, two decimals), `usuarios_registrados` (non-soft-deleted users registered in the range, regardless of active state), `pedidos_por_estado` and up to five `productos_top` entries using the top-products ranking.

#### Scenario: Summary reports period metrics

- **GIVEN** counted orders of different states created inside the range, plus users registered inside and outside the range
- **WHEN** an `ADMIN` requests `GET /api/v1/admin/metricas/resumen` with `desde` and `hasta`
- **THEN** `total_ventas` sums the counted order totals, `cantidad_pedidos` counts them, `usuarios_registrados` counts only non-deleted users registered in the range, `pedidos_por_estado` lists each non-cancelled state with its count, and `productos_top` returns at most five ranked products

#### Scenario: Summary with no data

- **GIVEN** no counted orders and no users in the range
- **WHEN** an `ADMIN` requests the summary
- **THEN** `total_ventas` is `0`, `cantidad_pedidos` is `0`, `usuarios_registrados` is `0`, `productos_top` is empty, and `pedidos_por_estado` lists the five non-cancelled states with count `0`

### Requirement: Sales evolution endpoint

`GET /api/v1/admin/metricas/ventas` SHALL accept optional `granularidad` (`dia` default, `semana` or `mes`) and return `granularidad`, `desde`, `hasta` and `puntos` ordered ascending, each with `periodo` (`YYYY-MM-DD` business-timezone bucket start), `monto_total` (sum of confirmed order totals, two decimals) and `cantidad_pedidos`. Buckets use `DATE_TRUNC` in `BUSINESS_TIMEZONE` (`America/Argentina/Buenos_Aires` by default): day at midnight, week starting Monday, month on day one; periods without confirmed orders MUST be omitted and an unknown granularity MUST respond `400`.

#### Scenario: Daily grouping

- **GIVEN** counted orders on two different UTC days
- **WHEN** an `ADMIN` requests sales evolution with `granularidad=dia`
- **THEN** each day appears once in ascending order with `periodo` equal to that UTC date, its summed `monto_total` and its `cantidad_pedidos`

#### Scenario: Weekly and monthly grouping

- **GIVEN** counted orders across weeks and months
- **WHEN** an `ADMIN` requests `granularidad=semana` or `granularidad=mes`
- **THEN** orders are grouped into UTC week buckets starting Monday or month buckets starting on day one, with summed amounts and counts

#### Scenario: Invalid granularity rejected

- **WHEN** an `ADMIN` sends a `granularidad` other than `dia`, `semana` or `mes`
- **THEN** the system responds `400` with a field error identifying `granularidad`

#### Scenario: Empty sales evolution

- **GIVEN** no counted orders in the range
- **WHEN** an `ADMIN` requests sales evolution
- **THEN** the response contains an empty `puntos` array

### Requirement: Top products endpoint

`GET /api/v1/admin/metricas/productos-top` SHALL accept optional `desde`, `hasta` and `top` (integer 1..100, default 10) and return `top`, `desde`, `hasta` and `items` ranked by `cantidad_vendida` descending, then `ingreso_total` descending, then `producto_id` ascending. Each item MUST include `producto_id`, `nombre`, `cantidad_vendida` and `ingreso_total` (two decimals, sum of snapshot price times quantity).

#### Scenario: Ranking by quantity and revenue

- **GIVEN** counted order lines for several products, including a product whose price changed after an order
- **WHEN** an `ADMIN` requests `GET /api/v1/admin/metricas/productos-top`
- **THEN** products are ordered by total quantity sold and each item reports its current stored name, total quantity and total revenue computed from the snapshot prices

#### Scenario: Limit and tie-break

- **GIVEN** more products than `top` and products with equal quantity sold
- **WHEN** an `ADMIN` requests the ranking with `top=2`
- **THEN** at most two items are returned, ordered by higher revenue and then lower `producto_id` when quantities tie

#### Scenario: Invalid top rejected

- **WHEN** `top` is not an integer within `1..100`
- **THEN** the system responds `400` with a field error identifying `top`

#### Scenario: Empty ranking

- **GIVEN** no counted order lines in the range
- **WHEN** an `ADMIN` requests the ranking
- **THEN** `items` is an empty array

### Requirement: Orders by state endpoint

`GET /api/v1/admin/metricas/pedidos-por-estado` SHALL return `desde`, `hasta`, `total` and `items` containing one entry per non-cancelled state (`PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`) ordered by state order, each with `estado_codigo` and `cantidad`, including states with zero orders. `total` MUST equal the sum of the item counts.

#### Scenario: Distribution across non-cancelled states

- **GIVEN** counted orders in several states and one cancelled order in the range
- **WHEN** an `ADMIN` requests `GET /api/v1/admin/metricas/pedidos-por-estado`
- **THEN** the five non-cancelled states appear in state order with their counts, the cancelled order is absent, and `total` equals the sum of the item counts

#### Scenario: Distribution with no orders

- **GIVEN** no counted orders in the range
- **WHEN** an `ADMIN` requests the distribution
- **THEN** the five non-cancelled states are listed with `cantidad` equal to `0` and `total` equal to `0`

### Requirement: Metrics dashboard KPIs and period controls

The `/admin/metricas` page SHALL be available only to `ADMIN` and MUST show KPI values for total sales, counted orders and registered users plus a period selector with `desde`/`hasta` date inputs and a `granularidad` select. It MUST default to the last 30 UTC days and `granularidad=dia`, re-query when a filter changes, and show a validation message without calling the API when `desde > hasta`.

#### Scenario: Admin loads the dashboard

- **GIVEN** an authenticated `ADMIN`
- **WHEN** the admin opens `/admin/metricas`
- **THEN** the page shows total sales, counted orders and registered users, date inputs initialized to the last 30 UTC days, and the granularity selector set to `dia`

#### Scenario: Filter changes refresh the metrics

- **GIVEN** the dashboard is loaded
- **WHEN** the admin changes a date or the granularity
- **THEN** the metric queries are re-issued with the new parameters without a page reload

#### Scenario: Inverted date range blocked client-side

- **GIVEN** the dashboard is loaded
- **WHEN** the admin sets `desde` later than `hasta`
- **THEN** the page shows a range validation message and sends no metric request

#### Scenario: Non-admin denied

- **GIVEN** an authenticated `CLIENT`, `STOCK` or `PEDIDOS` user
- **WHEN** the user opens `/admin/metricas`
- **THEN** the 403 page is shown and the dashboard is not rendered

### Requirement: Metrics dashboard charts and states

The dashboard SHALL render a sales evolution line chart showing amount and order count per period, a top-products bar chart showing each product's name, quantity sold and revenue, and an order-state pie chart with a label or legend per state. It MUST show loading, error and empty states, and expose the chart values as accessible text content.

#### Scenario: Charts show summary data

- **GIVEN** metric responses with sales periods, ranked products and state counts
- **WHEN** the dashboard renders
- **THEN** the sales chart shows amount and order counts, the ranking chart shows product names, quantities and revenues, and the state chart shows each state count

#### Scenario: Loading, error and empty states

- **WHEN** metric queries are loading, fail, or return no data
- **THEN** the page shows a loading status, an error alert, or an explicit empty-state message respectively instead of misleading chart data

#### Scenario: Accessible chart values

- **GIVEN** metric chart data is rendered
- **WHEN** the dashboard is inspected by assistive technology
- **THEN** the KPI values, ranked product names with quantities and revenues, and state counts are available as text content, not only inside the chart graphics
