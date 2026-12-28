# pedidos Specification

## Purpose

Lets an authenticated client turn the current cart into a persistent order: validating address ownership, payment method, product availability and stock, creating the order in `PENDIENTE` atomically with its lines and initial history record, and guiding the user through checkout and confirmation.

## Requirements

### Requirement: Create order endpoint

The system SHALL expose `POST /api/v1/pedidos` accepting `direccion_id`, `forma_pago_codigo`, optional `notas`, and a non-empty `items` list of `{ producto_id, cantidad, exclusiones?, nota?, precio_unitario? }`. It MUST reject empty item lists, quantities below 1, or unknown fields with `400` field errors.

#### Scenario: Valid order creation
- **GIVEN** an authenticated `CLIENT` with an owned address, an enabled payment method, and a non-empty list of available products with enough stock
- **WHEN** the client posts the order
- **THEN** the system responds `201` with the created order including its `id`, `estado_codigo`, `forma_pago_codigo`, `subtotal`, `costo_envio`, `total`, `notas`, `direccion_snapshot`, `items`, and `created_at`

#### Scenario: Invalid payload rejected
- **WHEN** a client sends an order request with an empty `items` list, a `cantidad` of 0, or an unknown field
- **THEN** the system responds `400` with the standard RFC 7807 envelope and field errors and creates no order

### Requirement: Order starts pending with initial history

Every created order with an online payment method (`MERCADOPAGO`, `TARJETA`) SHALL have `estado_codigo = PENDIENTE` and insert one `HistorialEstadoPedido` record with `estado_desde = NULL`, `estado_nuevo = PENDIENTE`, the authenticated user as actor, and no cancellation motive. Orders created with `EFECTIVO` MUST be auto-confirmed inside the same Unit of Work transaction: decrementing product stock atomically, setting `estado_codigo = CONFIRMADO`, and inserting two history records (`NULL -> PENDIENTE` by the user, followed by `PENDIENTE -> CONFIRMADO` by `SISTEMA`).

#### Scenario: Initial state and audit record for online payment
- **WHEN** an order with `MERCADOPAGO` or `TARJETA` is created successfully
- **THEN** the order reads `PENDIENTE` and exactly one history row exists for it with `estado_desde` null, `estado_nuevo = PENDIENTE`, and the creator as `usuario_id`

#### Scenario: Cash order auto-confirmed on creation
- **WHEN** an order with `EFECTIVO` is created successfully
- **THEN** the `201` response reports `estado_codigo = CONFIRMADO`, product stock is decremented atomically inside the same transaction, and two history rows exist (`NULL -> PENDIENTE` by the user and `PENDIENTE -> CONFIRMADO` with `usuario_id = NULL`)

#### Scenario: Response reports initial status
- **WHEN** the client receives the `201` creation response
- **THEN** `estado_codigo` is `CONFIRMADO` for `EFECTIVO` and `PENDIENTE` for `MERCADOPAGO` or `TARJETA`

### Requirement: Order total and shipping cost

The order `subtotal` SHALL equal the sum of each line's `cantidad × precio_snapshot`. The order MUST store a `costo_envio` equal to the current `costo_envio` system configuration value (default `50.00` when absent or unreadable) and a `total` equal to `subtotal + costo_envio`, calculated during creation.

#### Scenario: Total includes shipping

- **GIVEN** no `costo_envio` override is configured
- **WHEN** an order is created with two lines whose snapshot subtotals sum to `2500.00`
- **THEN** `costo_envio` is `50.00`, `subtotal` is `2500.00`, and `total` is `2550.00`

#### Scenario: Configured shipping cost applied at creation

- **GIVEN** the system configuration sets `costo_envio` to `75.00`
- **WHEN** an order is created with snapshot subtotals summing to `2500.00`
- **THEN** the order stores `costo_envio = 75.00` and `total = 2575.00`

#### Scenario: Later configuration changes do not alter existing orders

- **GIVEN** an order was created with `costo_envio = 50.00`
- **WHEN** `costo_envio` configuration is changed afterwards
- **THEN** the existing order keeps its stored `costo_envio = 50.00` and original `total`

#### Scenario: Monetary values with two decimals

- **WHEN** the order response exposes `subtotal`, `costo_envio`, `total`, or line subtotals
- **THEN** each monetary value is serialized with two-decimal precision

### Requirement: Order address ownership validation

The order's `direccion_id` MUST reference an existing delivery address owned by the authenticated user. A nonexistent address or one owned by another user MUST respond `404` without revealing ownership and MUST NOT create an order.

#### Scenario: Own address accepted
- **WHEN** a client creates an order selecting one of their own addresses
- **THEN** the order is created with a reference to that address and a copy of its fields in `direccion_snapshot`

#### Scenario: Another user's address rejected
- **WHEN** a client creates an order using a `direccion_id` that belongs to another user or does not exist
- **THEN** the system responds `404` with the standard error envelope and persists no order

### Requirement: Enabled payment method validation

`forma_pago_codigo` MUST match an existing row in `formas_pago` with `habilitado = true`. Active catalog methods are `MERCADOPAGO`, `TARJETA`, and `EFECTIVO`; `TRANSFERENCIA` is kept with `habilitado = false` to preserve historical orders and MUST be rejected on new orders. An unknown or disabled payment method MUST respond `400` with a `forma_pago_codigo` field error and MUST NOT create an order.

#### Scenario: Enabled payment method accepted
- **WHEN** a client creates an order with `MERCADOPAGO`, `TARJETA`, or `EFECTIVO` while that method is enabled
- **THEN** the order stores the selected `forma_pago_codigo`

#### Scenario: Disabled or unknown payment method rejected
- **WHEN** a client sends `TRANSFERENCIA` (disabled) or a payment method code that does not exist
- **THEN** the system responds `400` referencing `forma_pago_codigo` and persists no order

### Requirement: Atomic order creation

Order creation SHALL run in a single Unit of Work transaction. If any validation, stock check or insert fails, the system MUST persist no order, no order line and no history record, and MUST roll back every partial write.

#### Scenario: One invalid line blocks the whole order
- **WHEN** an order request contains one valid product line and one product that fails stock or availability validation
- **THEN** the system rejects the request and zero `Pedido`, `DetallePedido` and `HistorialEstadoPedido` rows exist afterwards

#### Scenario: Failure after a write rolls back
- **WHEN** an insert fails after another order write already ran inside the request
- **THEN** the transaction rolls back and none of those writes remain persisted

### Requirement: Ingredient exclusions on order lines

Each order line SHALL accept an optional `exclusiones` array of ingredient identifiers. Every exclusion MUST be an ingredient associated with that product with `es_removible = true`; invalid exclusions MUST respond `400` and MUST NOT create the order. Stored exclusions MUST be an `INTEGER[]` array of ingredient ids.

#### Scenario: Valid exclusions stored
- **WHEN** a client orders a product excluding one or more of its removable ingredients
- **THEN** the line stores those ingredient ids in `personalizacion` and the response returns them as an array

#### Scenario: Foreign or non-removable exclusion rejected
- **WHEN** a line excludes an ingredient not associated with the product or marked as not removable
- **THEN** the system responds `400` and creates no order

### Requirement: Order creation authorization

`POST /api/v1/pedidos` SHALL require a valid Bearer access token and MUST allow only `CLIENT` or `ADMIN` roles. Missing or invalid authentication MUST respond `401`; other authenticated roles MUST respond `403`.

#### Scenario: Unauthenticated request denied
- **WHEN** a request without a valid access token calls the order creation endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Non-client role denied
- **WHEN** an authenticated user with only `STOCK` or `PEDIDOS` calls the order creation endpoint
- **THEN** the system responds `403` with the standard error envelope

#### Scenario: Admin can create orders
- **WHEN** an authenticated `ADMIN` user sends a valid order request
- **THEN** the system authorizes the request and creates the order

### Requirement: Checkout wizard steps

The `/checkout` route SHALL require authentication and `CLIENT` or `ADMIN` role and SHALL walk the user through address, payment method and summary steps. The address step MUST list only the user's addresses with the default preselected; the payment step MUST offer the available payment methods; the summary MUST show items, selected address, payment method, optional notes, subtotal, shipping and total.

#### Scenario: Address step with saved addresses
- **WHEN** a client with saved addresses opens checkout
- **THEN** the page shows their addresses with the default address preselected and lets them continue with a selected address

#### Scenario: No saved addresses
- **WHEN** a client without addresses opens checkout
- **THEN** the page blocks continuing and offers a link to manage addresses

#### Scenario: Empty cart checkout
- **WHEN** a client with an empty cart opens checkout
- **THEN** the page shows an empty state with a link to the catalog and offers no confirmation action

#### Scenario: Payment method selection
- **WHEN** a client reaches the payment step
- **THEN** the page offers `MERCADOPAGO` (Checkout Pro redirect), `TARJETA` (embedded card form), and `EFECTIVO` (auto-confirmed) and requires a selected method before continuing to the summary

### Requirement: Cart cleared only after successful order

The checkout MUST call order creation only when the user confirms the summary. `clearCart` MUST run only after the creation request succeeds with `201`; a failed request MUST leave the cart items unchanged.

#### Scenario: Successful confirmation clears the cart
- **WHEN** the creation request returns `201`
- **THEN** the cart becomes empty and the confirmation screen is shown

#### Scenario: Failed confirmation keeps the cart
- **WHEN** the creation request fails with a validation or conflict error
- **THEN** the cart keeps all its lines and the user sees the error without a confirmation screen

### Requirement: Order confirmation screen

After a successful creation, the checkout SHALL show a confirmation screen with the order number, item summary, total, delivery address snapshot, and current status (`PENDIENTE - Esperando pago` for pending online orders, or `Confirmado` for auto-confirmed `EFECTIVO` orders). It MUST always include an action to view the order detail, and MUST include the `"Ir a pagar"` action only when `forma_pago_codigo` is `MERCADOPAGO` or `TARJETA` and `estado_codigo === 'PENDIENTE'`.

#### Scenario: Confirmation content
- **WHEN** an order is created successfully
- **THEN** the confirmation shows the order number, each item with quantity and snapshot price, the total, the address snapshot, and its current status

#### Scenario: Post-confirmation actions for pending online order
- **WHEN** the user is on the confirmation screen for a `PENDIENTE` `MERCADOPAGO` or `TARJETA` order
- **THEN** a "Ir a pagar" action navigates to the payment route for that order and a "Ver detalle del pedido" action navigates to the order detail route

#### Scenario: No payment action for cash, transfer, or non-pending orders
- **WHEN** the user is on the confirmation screen for an `EFECTIVO` (auto-confirmed) or historical `TRANSFERENCIA` order, or a rehydrated order that is no longer `PENDIENTE`
- **THEN** `"Ir a pagar"` is not shown and `"Ver detalle del pedido"` remains available

### Requirement: Checkout entry point from cart

The cart summary MUST expose an action to start checkout when the cart has items. Activating it MUST navigate to `/checkout` without modifying the cart.

#### Scenario: Start checkout from cart
- **WHEN** a client with items in the cart activates the checkout action in the cart summary or drawer
- **THEN** the app navigates to `/checkout` and the cart lines remain unchanged
