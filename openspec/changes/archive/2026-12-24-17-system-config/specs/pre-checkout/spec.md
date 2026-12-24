# Spec Delta

## MODIFIED Requirements

### Requirement: Pre-checkout validation endpoint

The system SHALL expose `POST /api/v1/pedidos/validar` accepting a non-empty `items` list of `{ producto_id, cantidad, exclusiones?, precio_unitario }`. It MUST respond `200` with `valido`, `cambios_precio`, `problemas`, `subtotal`, `costo_envio` (current system configuration value, default `50.00`) and `total`, and MUST NOT create or modify any order, line, history or product row.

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
