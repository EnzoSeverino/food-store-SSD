# stock Specification

## Purpose

Define how authorized staff inspect and change product inventory and availability, guaranteeing that stock can never become negative even under concurrent adjustments.

## Requirements

### Requirement: Availability toggle
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to change a product's availability through `PATCH /api/v1/productos/{id}/disponibilidad` with a required boolean `disponible`. Availability MUST be independent from the stock quantity, and the response MUST return the updated management product representation.

#### Scenario: Mark product unavailable
- **WHEN** an authorized user sets `disponible` to `false` on an active product
- **THEN** the system responds `200` with the product marked unavailable and the product disappears from public listing and public detail

#### Scenario: Mark product available again
- **WHEN** an authorized user sets `disponible` to `true` on an active product
- **THEN** the system responds `200` and the product is visible again in public reads while its stock quantity is unchanged

#### Scenario: Availability independent from stock
- **WHEN** an authorized user marks a product with zero stock as available
- **THEN** the product is available and public detail reports `hay_stock` as false without exposing the numeric stock

#### Scenario: Invalid availability payload
- **WHEN** an authorized user calls the endpoint without a boolean `disponible` field or with an unknown field
- **THEN** the system responds `400` with the standard validation envelope and leaves availability unchanged

### Requirement: Stock adjustment
The system SHALL allow `STOCK` or `ADMIN` to adjust a product's stock through `PATCH /api/v1/productos/{id}/stock` with an integer `cantidad` and an optional `operacion` of `incremento` (default) or `absoluto`. `incremento` adds the signed quantity to current stock; `absoluto` sets the stock to the given quantity, which MUST be zero or greater. The response MUST return the management product representation including `stock_cantidad`.

#### Scenario: Increment stock
- **WHEN** an authorized user sends `incremento` with a positive quantity
- **THEN** the stock quantity increases by that amount and the response includes the new `stock_cantidad`

#### Scenario: Decrement stock
- **WHEN** an authorized user sends `incremento` with a negative quantity that keeps the result zero or greater
- **THEN** the stock quantity decreases by that amount and the response includes the new `stock_cantidad`

#### Scenario: Set absolute stock
- **WHEN** an authorized user sends `absoluto` with a non-negative quantity
- **THEN** the stock quantity is set to that value and the response includes it

#### Scenario: Negative absolute stock rejected
- **WHEN** an authorized user sends `absoluto` with a negative quantity or a non-integer `cantidad`
- **THEN** the system responds `400` with a field-level validation error and leaves stock unchanged

### Requirement: Atomic non-negative stock invariant
Stock adjustments SHALL be applied atomically with a conditional database update so the stored stock can never become negative. When an `incremento` would produce a result below zero, the system MUST reject the request with `409` and MUST leave the stock unchanged; concurrent decrements MUST NOT drive the quantity below zero.

#### Scenario: Decrement below zero rejected
- **WHEN** an authorized user sends an `incremento` whose negative quantity exceeds the current stock
- **THEN** the system responds `409` with the standard error envelope and the stored stock remains at its previous value

#### Scenario: Concurrent decrements cannot overdraw
- **GIVEN** a product with a stock quantity that only covers one of two decrement requests
- **WHEN** both decrement requests are processed against the product
- **THEN** at most one succeeds, the other is rejected with `409`, and the final stored stock is zero or greater

### Requirement: Stock operations require an active product
Availability and stock operations SHALL target active products only. Requests for a product that does not exist or was soft-deleted MUST respond `404` and MUST NOT modify any row.

#### Scenario: Stock update on missing product
- **WHEN** an authorized user calls the stock endpoint for a nonexistent product identifier
- **THEN** the system responds `404` with the standard error envelope

#### Scenario: Stock update on deleted product
- **WHEN** an authorized user calls the availability or stock endpoint for a soft-deleted product
- **THEN** the system responds `404` and the deleted product remains unchanged

### Requirement: Stock management authorization
Availability and stock endpoints SHALL require authentication and MUST be restricted to users with role `STOCK` or `ADMIN`.

#### Scenario: Unauthenticated stock change denied
- **WHEN** a request without valid authentication calls the availability or stock endpoint
- **THEN** the system responds `401` with the standard error envelope and changes nothing

#### Scenario: Insufficient role denied
- **WHEN** an authenticated user without `STOCK` or `ADMIN` role calls the availability or stock endpoint
- **THEN** the system responds `403` with the standard error envelope and changes nothing
