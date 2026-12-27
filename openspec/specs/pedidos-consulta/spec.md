# pedidos-consulta Specification

## Purpose

Provides read-side visibility of orders for clients and order-management staff: role-scoped paginated lists with filters and full order detail with snapshots, exclusions, client data, address snapshot, totals, and state history.

## Requirements

### Requirement: Order list endpoint and pagination

The system SHALL expose `GET /api/v1/pedidos` accepting `skip` (>= 0, default 0), `limit` (1..100, default 20), and optional `estado`, `desde`, `hasta`, `busqueda`, and `solo_propios` (boolean, default `false`). It MUST return `{ items, total, skip, limit }` ordered by `created_at` descending with `id` as tie-breaker; each item MUST include `id`, `estado_codigo`, `created_at`, `total`, `cantidad_items` (sum of line quantities), and `cliente_nombre`.

#### Scenario: Paginated list response

- **WHEN** an authenticated user requests `GET /api/v1/pedidos?skip=0&limit=10`
- **THEN** the response contains `items`, `total`, `skip`, and `limit`, and each item has order number, state, creation date, total, item quantity sum, and client name

#### Scenario: Newest orders first

- **WHEN** multiple orders exist for the caller's scope
- **THEN** they are returned with the newest `created_at` first, using descending `id` when timestamps tie

#### Scenario: Invalid list parameters rejected

- **WHEN** a request sends an unknown `estado`, `skip < 0`, `limit < 1`, `limit > 100`, or malformed date filters
- **THEN** the system responds `400` with the standard RFC 7807 envelope and field errors

### Requirement: Order list visibility by role

Listing SHALL require a valid Bearer token. A user with `CLIENT` and without `PEDIDOS`/`ADMIN` MUST receive only their own orders; a user with `PEDIDOS` or `ADMIN` MUST receive all orders when `solo_propios` is `false` or omitted, and only their own orders (`usuario_id == actor.id`) when `solo_propios=true`; `STOCK` MUST receive `403` regardless of `solo_propios`; missing or invalid authentication MUST receive `401`.

#### Scenario: Client sees only own orders

- **GIVEN** two clients each with orders
- **WHEN** one client requests the order list
- **THEN** only that client's orders appear in `items` and `total`

#### Scenario: Manager and admin see all orders by default

- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests the order list without `solo_propios=true`
- **THEN** orders from every client appear in the response

#### Scenario: Manager and admin filter to own orders with solo_propios

- **GIVEN** orders owned by an `ADMIN` or `PEDIDOS` user alongside orders owned by other users
- **WHEN** that user requests `GET /api/v1/pedidos?solo_propios=true`
- **THEN** only orders owned by the caller appear in `items` and `total`

#### Scenario: Stock role denied list

- **WHEN** an authenticated `STOCK` user requests the order list
- **THEN** the system responds `403` and no orders are returned

#### Scenario: Unauthenticated list denied

- **WHEN** a request without a valid access token calls the order list endpoint
- **THEN** the system responds `401`

### Requirement: Order list filters and search

Listing SHALL filter by optional `estado` (a valid order state code), inclusive UTC date range `desde`/`hasta` on `created_at`, and optional `busqueda` matching the order number when numeric or the client's name case-insensitively otherwise. Filters MUST combine with role scope, and `total` MUST reflect the filtered result set; `desde > hasta` MUST respond `400`.

#### Scenario: Filter by state

- **GIVEN** orders in `PENDIENTE`, `CONFIRMADO`, and `EN_PREP`
- **WHEN** the caller requests the list with `estado=CONFIRMADO`
- **THEN** only `CONFIRMADO` orders are returned and `total` equals their count

#### Scenario: Filter by inclusive date range

- **GIVEN** orders created on different UTC dates
- **WHEN** the caller sends `desde` and `hasta` ISO dates
- **THEN** orders on both boundary dates are included and orders outside the range are excluded

#### Scenario: Date range with start after end rejected

- **WHEN** the caller sends `desde` later than `hasta`
- **THEN** the system responds `400` with a field error and returns no list

#### Scenario: Search by order number or client name

- **WHEN** a `PEDIDOS` or `ADMIN` caller searches with a numeric order number or part of a client's name
- **THEN** matching orders are returned and non-matching orders are excluded

#### Scenario: Search never widens client scope

- **GIVEN** an order owned by another client
- **WHEN** a `CLIENT` searches by the other client's name or that order number
- **THEN** the other client's order is not returned

### Requirement: Order detail endpoint

The system SHALL expose `GET /api/v1/pedidos/{id}` returning `id`, `estado_codigo`, `forma_pago_codigo`, `notas`, `direccion_snapshot`, `cliente`, `items`, `historial`, `subtotal`, `costo_envio`, `total`, `created_at`, and `updated_at`. An unknown order id MUST respond `404` with the standard error envelope.

#### Scenario: Successful detail response

- **GIVEN** an existing order readable by the caller
- **WHEN** the caller requests `GET /api/v1/pedidos/{id}`
- **THEN** the system responds `200` with the order's full detail including items, client, address snapshot, history, and monetary totals

#### Scenario: Unknown order detail

- **WHEN** an authorized user requests detail for an order id that does not exist
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Order detail authorization

`GET /api/v1/pedidos/{id}` SHALL require a valid Bearer token. `PEDIDOS` and `ADMIN` MUST read any order; a `CLIENT` MUST read only their own order and MUST receive `403` for another user's order; `STOCK` MUST receive `403`; missing or invalid authentication MUST receive `401`.

#### Scenario: Owner client reads own detail

- **GIVEN** an order owned by the authenticated `CLIENT`
- **WHEN** the client requests its detail
- **THEN** the system responds `200`

#### Scenario: Client denied another client's detail

- **GIVEN** an order owned by another user
- **WHEN** an authenticated `CLIENT` requests its detail
- **THEN** the system responds `403` and exposes no order data

#### Scenario: Manager and admin read any detail

- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests the detail of any existing order
- **THEN** the system responds `200`

#### Scenario: Stock role and unauthenticated detail denied

- **WHEN** a `STOCK` user or a request without a valid access token requests order detail
- **THEN** the system responds `403` for `STOCK` and `401` without authentication

### Requirement: Order detail line snapshots and exclusions

Detail items MUST include `producto_id`, `nombre_snapshot`, `precio_snapshot`, `cantidad`, `personalizacion` ids, `exclusiones` as `{ ingrediente_id, nombre }`, `nota`, and `subtotal`. Snapshots MUST NOT be recalculated from live product data; exclusion names MUST remain resolvable after the ingredient is soft-deleted.

#### Scenario: Snapshot survives later product changes

- **GIVEN** an order created with snapshot name and price
- **WHEN** the product is renamed, repriced, or soft-deleted before the detail is read
- **THEN** detail still returns the original `nombre_snapshot` and `precio_snapshot`

#### Scenario: Exclusions resolved to ingredient names

- **GIVEN** an order line excluding ingredients, including one later soft-deleted
- **WHEN** the detail is read
- **THEN** each exclusion appears with its `ingrediente_id` and ingredient name

#### Scenario: Line subtotal from snapshot

- **GIVEN** an order line with quantity and snapshot price
- **WHEN** the detail is read
- **THEN** its `subtotal` equals `cantidad × precio_snapshot` with two-decimal monetary precision

### Requirement: Order detail address snapshot and totals

Detail MUST return the stored `direccion_snapshot` and preserve it after the source address is edited or deleted. `subtotal` MUST be computed from snapshot lines, `costo_envio` from the stored order value, and `total` from the stored order value.

#### Scenario: Address snapshot returned unchanged

- **GIVEN** an order with a stored address snapshot whose original address was edited or deleted
- **WHEN** the detail is read
- **THEN** `direccion_snapshot` still contains the original street, number, apartment, city, and postal code

#### Scenario: Stored totals shown

- **GIVEN** an order with snapshot lines and stored shipping cost
- **WHEN** the detail is read
- **THEN** `subtotal`, `costo_envio`, and `total` reflect the snapshot lines and stored values rather than current product prices

### Requirement: Order detail history and client data

Order detail MUST include `cliente` with `id`, `nombre`, `apellido`, and `email`, resolved even for a soft-deleted user, and `historial` with chronological entries ordered by `created_at` and `id`, resolving actors as the user's display name or `SISTEMA` when `usuario_id` is null.

#### Scenario: Client data included

- **GIVEN** an order whose owner was later soft-deleted
- **WHEN** an authorized user reads the detail
- **THEN** `cliente` returns the owner's id, name, and email

#### Scenario: History included chronologically

- **GIVEN** an order with creation and later transition records
- **WHEN** the detail is read
- **THEN** `historial` lists the initial `estado_desde = null` record first, then transitions in order with actor and motive when present

### Requirement: Client order list UI

The `/pedidos` page for `CLIENT` and `ADMIN` SHALL request `GET /api/v1/pedidos` with `solo_propios=true` and show only the caller's own orders with order number, date, current state, total, and item count, newest first. It MUST support filtering by state, pagination with total, loading/error/empty states, and navigation to `/pedidos/:pedidoId`. `/gestion/pedidos` MUST continue omitting `solo_propios` to display the global management list.

#### Scenario: Client lists and filters own orders

- **GIVEN** a client with orders
- **WHEN** the page loads and the client selects a state filter
- **THEN** matching orders are shown with number, date, state, total, and item count, and each links to its detail route

#### Scenario: Empty and error states

- **WHEN** the client has no orders or the list request fails
- **THEN** the page shows an explicit empty state or error alert instead of a table of results

### Requirement: Client order detail UI

The `/pedidos/:pedidoId` page for `CLIENT` and `ADMIN` SHALL display the order detail from the detail endpoint, including snapshot lines with quantities, prices, subtotals and exclusion names, address snapshot, totals, current state, and chronological history timeline. It MUST show loading and error states and MUST NOT offer management transition actions.

#### Scenario: Client sees full order detail

- **GIVEN** an order owned by the authenticated client
- **WHEN** the client opens `/pedidos/:pedidoId`
- **THEN** the page shows the order number, state, items with snapshot prices and exclusion names, address snapshot, totals, and history timeline without FSM action buttons

#### Scenario: Detail access error shown

- **WHEN** the detail request fails with `403` or `404`
- **THEN** the page shows an error message and no order content or timeline

### Requirement: Checkout confirmation rehydration

After a successful order creation, checkout SHALL persist only the created order id for the browser session and SHALL rehydrate the confirmation view from `GET /api/v1/pedidos/{id}` after refresh or revisit when the cart is empty and no newer order was created. The rehydrated screen MUST show canonical detail and keep detail/payment actions; a failed detail load MUST NOT show stale confirmation data.

#### Scenario: Confirmation survives refresh

- **GIVEN** an order was created successfully and its id was persisted for the session
- **WHEN** `/checkout` is refreshed while the cart is empty
- **THEN** the confirmation is rebuilt from the detail endpoint and still shows the order number, items, address, totals, state, and the detail/payment actions

#### Scenario: New checkout ignores an old confirmation

- **WHEN** the user starts a new checkout with items in the cart while an old order id is persisted
- **THEN** the new checkout flow is shown instead of the old confirmation

#### Scenario: Unavailable confirmation detail falls back

- **WHEN** the persisted order id cannot be loaded from the detail endpoint
- **THEN** no stale confirmation is shown and the page shows an error or normal checkout state

### Requirement: Order management panel UI

The `/gestion/pedidos` page for `PEDIDOS` and `ADMIN` SHALL show a paginated table of all orders with order number, date, client, state, total, and item count, with filters by state and date range and search by order number or client name. Selecting an order MUST show its full detail, the existing FSM controls, and the state timeline; successful transitions MUST refresh the detail and timeline.

#### Scenario: Management table filters and searches

- **GIVEN** orders from multiple clients in different states and dates
- **WHEN** a manager filters by state/date or searches by order number or client name
- **THEN** the table and pagination total reflect the filtered result set

#### Scenario: Selecting an order shows detail and controls

- **GIVEN** an order in `CONFIRMADO`
- **WHEN** a `PEDIDOS` user selects it in the table
- **THEN** the page shows its full detail, available FSM advance/cancel controls, and chronological timeline

#### Scenario: Transition refreshes panel data

- **GIVEN** a selected order in `CONFIRMADO`
- **WHEN** the user confirms an advance transition
- **THEN** the detail state, table row, and timeline refresh without a manual page reload

### Requirement: Order detail includes latest payment summary

`GET /api/v1/pedidos/{id}` SHALL include a `pago` field containing the latest payment attempt (`id`, `mp_status`, `mp_status_detail`, `monto`, `updated_at`) or `null` when the order has no payment attempts. The existing detail fields and authorization rules MUST remain unchanged.

#### Scenario: Detail includes latest attempt
- **GIVEN** an order with an older rejected attempt and a newer approved attempt
- **WHEN** an authorized user requests the order detail
- **THEN** `pago` returns the newer attempt's status, amount, and last update

#### Scenario: Detail without attempts
- **GIVEN** an order with no payment attempts
- **WHEN** an authorized user requests the order detail
- **THEN** `pago` is `null` and all existing detail fields remain present

### Requirement: Order detail payment block UI

The client and management order detail views SHALL show the latest payment status, amount, and last update when `pago` exists, and SHALL offer a pay action linking to `/pagar/:pedidoId` for `PENDIENTE` `MERCADOPAGO` orders. After a rejected or cancelled attempt the action MUST read as a retry; after approval the page MUST show the approved state; non-MercadoPago orders MUST NOT show a card payment action.

#### Scenario: Pending order with rejected attempt offers retry
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order whose latest attempt is `rejected`
- **WHEN** the client opens `/pedidos/:pedidoId`
- **THEN** the payment block shows the rejection status and a retry action that navigates to `/pagar/:pedidoId`

#### Scenario: Approved payment shown on detail
- **GIVEN** an order with an approved payment
- **WHEN** an authorized user opens its detail
- **THEN** the payment block shows the approved status, amount, and last update

#### Scenario: Non-MercadoPago order has no card action
- **GIVEN** a `PENDIENTE` order whose payment method is `EFECTIVO` or `TRANSFERENCIA`
- **WHEN** the user opens its detail
- **THEN** no card pay or retry action is shown
