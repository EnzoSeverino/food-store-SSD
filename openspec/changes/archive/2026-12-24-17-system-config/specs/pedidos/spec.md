# Spec Delta

## MODIFIED Requirements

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
