# snapshots Specification

## Purpose

Preserves what the client bought at the moment of order creation: product name and unit price on each order line and the delivery address on the order, so later catalog or address changes never alter historical orders.

## Requirements

### Requirement: Product name and price snapshot on lines

Each order line SHALL store `nombre_snapshot` copied from the product's name and `precio_snapshot` copied from `Producto.precio_base` at creation time. The line MUST persist those values together with `producto_id`, `cantidad`, `personalizacion` and `nota` and MUST return them in the creation response.

#### Scenario: Line snapshot values
- **WHEN** an order is created for a product named "Milanesa" with `precio_base` `1250.00` and quantity 2
- **THEN** the line stores `nombre_snapshot = "Milanesa"`, `precio_snapshot = 1250.00`, `cantidad = 2`, and the response returns the same values with line subtotal `2500.00`

#### Scenario: Snapshot uses current price at creation
- **WHEN** the product price was changed after the item entered the cart but before order creation
- **THEN** the persisted `precio_snapshot` is the product price in effect at order creation

### Requirement: Price snapshot immutability

Once persisted, order line snapshots MUST NOT change when the product's name or `precio_base` is updated or the product is soft-deleted. The order `total` MUST remain based on the snapshot prices.

#### Scenario: Product price changes after order
- **GIVEN** an order created with `precio_snapshot` `1250.00` and total `2550.00`
- **WHEN** the product's `precio_base` is updated to `2000.00`
- **THEN** the saved order line still returns `precio_snapshot` `1250.00` and the order total remains `2550.00`

#### Scenario: Product name changes after order
- **GIVEN** an order line snapshot with `nombre_snapshot = "Milanesa"`
- **WHEN** the product is renamed or soft-deleted afterwards
- **THEN** the order line still returns `nombre_snapshot = "Milanesa"` and can still be read

### Requirement: Delivery address snapshot

Creation SHALL copy the selected address fields `calle`, `numero`, `piso_departamento`, `ciudad` and `codigo_postal` into the order's `direccion_snapshot`. The snapshot MUST remain readable after the source address is updated or deleted; deleting the address MAY clear the order's `direccion_id` reference but MUST NOT alter `direccion_snapshot`.

#### Scenario: Address snapshot content
- **WHEN** an order is created with an address
- **THEN** the order response includes a `direccion_snapshot` object with the address's street, number, apartment or unit, city and postal code

#### Scenario: Address edited after order
- **GIVEN** an order created with an address snapshot
- **WHEN** the client edits the original delivery address
- **THEN** the order still returns the original address snapshot instead of the edited fields

#### Scenario: Address deleted after order
- **GIVEN** an order created with an address snapshot
- **WHEN** the client deletes the original delivery address
- **THEN** the order still returns the same snapshot and its order-dependent totals remain unchanged

### Requirement: Totals computed from snapshots

The order `subtotal` SHALL be the sum of `cantidad × precio_snapshot` for every line and the order `total` MUST be `subtotal + costo_envio`. Neither value MUST be recalculated from live product prices on later reads.

#### Scenario: Total based on snapshots
- **WHEN** an order with several lines is created
- **THEN** its subtotal equals the sum of each line's `cantidad × precio_snapshot` and its total equals that subtotal plus `costo_envio`

#### Scenario: Later price change does not recalculate order
- **WHEN** one of the ordered products changes price after the order exists
- **THEN** the stored subtotal and total of the existing order do not change
