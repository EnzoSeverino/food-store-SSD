# pre-checkout Specification

## Purpose

Gives the checkout a read-only pre-validation step that detects unavailable products, insufficient stock and price changes since items were added to the cart, and lets the client explicitly resolve price drift before creating an order.

## Requirements

### Requirement: Pre-checkout validation endpoint

The system SHALL expose `POST /api/v1/pedidos/validar` accepting a non-empty `items` list of `{ producto_id, cantidad, exclusiones?, precio_unitario }`, with `cantidad` bounded to `1..1000` (same bound on `POST /api/v1/pedidos`). It MUST respond `200` with `valido`, `cambios_precio`, `problemas`, `subtotal` (summing only items without problems), `costo_envio` (current system configuration value, default `50.00`) and `total`, and MUST NOT create or modify any order, line, history or product row.

#### Scenario: Valid cart without drift

- **GIVEN** no `costo_envio` override is configured
- **WHEN** a client validates items whose products are available, have enough stock, and match the sent cart prices
- **THEN** the response is `200` with `valido = true`, empty `problemas` and empty `cambios_precio`, subtotal from current prices, `costo_envio = 50.00` and matching total

#### Scenario: Valid cart with configured shipping cost

- **GIVEN** the system configuration sets `costo_envio` to `75.00`
- **WHEN** a client validates items whose products are available, have enough stock, and match the sent cart prices with subtotal `2500.00`
- **THEN** the response is `200` with `valido = true`, `costo_envio = 75.00` and `total = 2575.00`

#### Scenario: Invalid validation payload

- **WHEN** a client sends an empty `items` list, a `cantidad` below 1, a missing `precio_unitario`, or an unknown field
- **THEN** the system responds `400` with the standard validation envelope

#### Scenario: Pre-checkout authorization

- **WHEN** an unauthenticated request or a user without `CLIENT` or `ADMIN` role calls the validation endpoint
- **THEN** the system responds `401` or `403` respectively with the standard error envelope

### Requirement: Stock, availability and exclusion problems reported

Validation SHALL report each product that cannot be purchased in `problemas`, with `producto_id`, `nombre` when the product exists, a `codigo` of `no_encontrado`, `eliminado`, `no_disponible`, `stock_insuficiente` or `exclusion_invalida`, `cantidad_solicitada` and `stock_disponible` when available. Quantities of repeated lines of the same product MUST be summed before comparing against stock. For existing available products, every ingredient id in `exclusiones` MUST belong to the product with `es_removible = true`; otherwise `exclusion_invalida` MUST be reported. Products with any problem MUST be excluded from `subtotal`.

#### Scenario: Insufficient stock reports remaining quantity
- **WHEN** the cart requests 3 units of a product that has stock 2
- **THEN** `problemas` contains an entry for that product with `codigo = stock_insuficiente`, `cantidad_solicitada = 3` and `stock_disponible = 2`, and `valido = false`

#### Scenario: Unavailable or deleted product reported
- **WHEN** a cart product is `disponible = false` or soft-deleted
- **THEN** `problemas` contains an entry for that product with `codigo = no_disponible` or `eliminado` respectively, and `valido = false`

#### Scenario: Repeated product lines aggregated
- **WHEN** the cart has two lines of the same product requesting 2 and 2 units while stock is 3
- **THEN** validation reports the product as `stock_insuficiente` with `cantidad_solicitada = 4` and `stock_disponible = 3`

### Requirement: Price drift detection

Validation SHALL compare each item's `precio_unitario` (the cart price) with the product's current `precio_base`. Every difference MUST appear in `cambios_precio` as `{ producto_id, nombre, precio_carrito, precio_actual }` and MUST make `valido = false`.

#### Scenario: Price increased since added to cart
- **WHEN** a cart line holds price `1000.00` and the product's current price is `1200.00`
- **THEN** `cambios_precio` includes `{ producto_id, nombre, precio_carrito: 1000.00, precio_actual: 1200.00 }` and `valido = false`

#### Scenario: Price decreased since added to cart
- **WHEN** a cart line holds price `1200.00` and the product's current price is `1000.00`
- **THEN** the drift is reported the same way with the cart price as `precio_carrito` and the current price as `precio_actual`

### Requirement: Creation revalidates stock and expected price

Order creation MUST revalidate availability and sufficient stock inside its transaction and MUST reject the request with `409` if a line's `precio_unitario` differs from the current product price. On conflict the system MUST persist no order and the UI MUST refresh pre-checkout validation.

#### Scenario: Price changed between validation and confirmation
- **WHEN** the client confirms with `precio_unitario = 1000.00` but the product's current price is `1200.00`
- **THEN** the system responds `409` with the standard error envelope, persists no order, and the UI re-runs validation showing the drift

#### Scenario: Stock became insufficient before confirmation
- **WHEN** stock drops below the requested quantity between validation and confirmation
- **THEN** the system responds `409` naming the affected product and available stock, persists no order, and the cart stays intact

### Requirement: Checkout UI shows validation problems

The checkout summary SHALL run pre-checkout validation before enabling order confirmation. When `problemas` is non-empty it MUST show each affected product with its reason and remaining stock, and MUST offer an action to remove that product's lines from the cart and revalidate.

#### Scenario: Insufficient stock shown in checkout
- **WHEN** validation returns a `stock_insuficiente` problem with `stock_disponible = 2`
- **THEN** the summary shows the product name and that only 2 units remain, and disables order confirmation

#### Scenario: Unavailable product removal
- **WHEN** validation reports a product as unavailable or deleted and the user chooses to remove it from the cart
- **THEN** all cart lines of that product are removed and validation runs again

### Requirement: Explicit price drift resolution in checkout

When `cambios_precio` is non-empty the checkout MUST show each affected product's old and new price and MUST require an explicit choice: accept the new prices and continue, or return to the cart. Accepting MUST update the affected cart line prices to the current values and revalidate before confirmation is enabled.

#### Scenario: Accept new prices
- **WHEN** the user accepts the reported price changes
- **THEN** the affected cart lines adopt the new unit prices, validation runs again, and confirmation becomes available only when no problems or drift remain

#### Scenario: Return to cart instead of accepting
- **WHEN** the user chooses to return to the cart on the price drift notice
- **THEN** the app navigates back to the cart, the cart keeps its previous prices, and no order is created
