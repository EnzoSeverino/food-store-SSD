# configuracion Specification

## Purpose

Provides an auditable key-value system configuration managed by `ADMIN` users, with typed values applied immediately to runtime behavior such as order shipping cost, plus the admin configuration panel.

## Requirements

### Requirement: System configuration storage

The system SHALL persist system configuration as key-value rows in a `configuracion` table with `clave`, `valor`, nullable `actualizado_por_id` and nullable `actualizado_en`. Recognized keys and types are `costo_envio` (decimal, default `50.00`), `horario_atencion`, `zona_entrega` and `mensaje_sistema` (text, with defaults). Missing rows MUST resolve to the catalog default.

#### Scenario: Unpersisted keys resolve to catalog defaults

- **GIVEN** no configuration rows are stored
- **WHEN** the configuration is read
- **THEN** `costo_envio` is `50.00` and the text keys use their catalog default values and types

#### Scenario: Stored row overrides the catalog default

- **GIVEN** a `configuracion` row for `costo_envio` with value `60.00`
- **WHEN** the configuration is read
- **THEN** the effective `costo_envio` value is `60.00` instead of the default

### Requirement: Configuration endpoints authorization

`GET` and `PUT /api/v1/admin/configuracion` SHALL require a valid Bearer access token and the `ADMIN` role resolved from current database assignments. Missing or invalid authentication MUST respond `401`; authenticated `CLIENT`, `STOCK` or `PEDIDOS` users MUST respond `403` without returning configuration data or applying changes.

#### Scenario: Request without token rejected

- **WHEN** a request without a valid access token calls either configuration endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Non-admin role denied

- **GIVEN** authenticated users holding `CLIENT`, `STOCK` or `PEDIDOS` roles
- **WHEN** any of them calls either configuration endpoint
- **THEN** the system responds `403` and applies no configuration change

#### Scenario: Admin authorized

- **GIVEN** an authenticated user with the `ADMIN` role
- **WHEN** the user calls either configuration endpoint with valid input
- **THEN** the request is authorized and responds `200`

### Requirement: Read system configuration endpoint

`GET /api/v1/admin/configuracion` SHALL return `200` with `items` containing every recognized key ordered by `clave`, each with `clave`, `valor`, `tipo` (`decimal` or `texto`), `actualizado_por_id`, `actualizado_por` (actor display name or email, or `null`) and `actualizado_en` (or `null` when never updated).

#### Scenario: Defaults returned when nothing was updated

- **GIVEN** no configuration overrides exist
- **WHEN** an `ADMIN` calls `GET /api/v1/admin/configuracion`
- **THEN** `items` lists `costo_envio`, `horario_atencion`, `mensaje_sistema` and `zona_entrega` with their default values and types, and every audit field is `null`

#### Scenario: Persisted values include audit metadata

- **GIVEN** an `ADMIN` updated `costo_envio` to `75.00`
- **WHEN** an `ADMIN` calls `GET /api/v1/admin/configuracion`
- **THEN** the `costo_envio` item returns `valor = "75.00"`, `tipo = "decimal"`, the acting admin's id, display name and the update timestamp

### Requirement: Update configuration validation

`PUT /api/v1/admin/configuracion` SHALL accept `{ "items": [{ "clave", "valor" }] }` with a non-empty list of unique recognized keys and string values. `costo_envio` MUST be a decimal within `0..99999999.99` with at most two decimals; text values MUST be non-empty after trimming and at most 200 characters. Invalid payloads MUST respond `400` with field errors and persist no change.

#### Scenario: Unknown key rejected

- **WHEN** an `ADMIN` sends an `items` entry whose `clave` is not a recognized key
- **THEN** the system responds `400` with an error identifying that item's `clave` and persists no change

#### Scenario: Duplicate key rejected

- **WHEN** an `ADMIN` sends two entries with the same `clave`
- **THEN** the system responds `400` with an error identifying the duplicate key and persists no change

#### Scenario: Invalid decimal value rejected

- **WHEN** an `ADMIN` sets `costo_envio` to a negative number, more than two decimals, a non-numeric text, or a value above `99999999.99`
- **THEN** the system responds `400` with an error identifying the invalid value and persists no change

#### Scenario: Invalid text value rejected

- **WHEN** an `ADMIN` sets a text key to an empty or whitespace-only value, or to more than 200 characters
- **THEN** the system responds `400` with an error identifying the invalid value and persists no change

#### Scenario: Empty list or unknown field rejected

- **WHEN** an `ADMIN` sends an empty `items` list or an unknown request field
- **THEN** the system responds `400` with the standard validation envelope and persists no change

#### Scenario: Decimal normalized to two decimals

- **WHEN** an `ADMIN` sets `costo_envio` to `"60"`
- **THEN** the update succeeds and the returned and stored value is `"60.00"`

### Requirement: Public operational configuration endpoint

The system SHALL expose a public `GET /api/v1/configuracion/publica` endpoint returning `200` with a flat JSON object containing the four non-sensitive operational keys without audit metadata: `costo_envio` (numeric float with up to two decimals), `horario_atencion`, `mensaje_sistema`, and `zona_entrega`. Missing or corrupt stored rows MUST resolve to catalog defaults.

#### Scenario: Public storefront reads defaults without authentication

- **GIVEN** no configuration rows are stored
- **WHEN** an anonymous client calls `GET /api/v1/configuracion/publica`
- **THEN** the response is `200` with `costo_envio: 50.0`, default strings for `horario_atencion`, `mensaje_sistema` and `zona_entrega`, and no audit fields

#### Scenario: Corrupt stored row can be repaired with default value

- **GIVEN** a stored `configuracion` row contains an unreadable value (for example `"abc"` for `costo_envio`)
- **WHEN** an `ADMIN` sends `PUT /api/v1/admin/configuracion` with `costo_envio = "50.00"` (the default)
- **THEN** the system compares against the raw stored value, detects the change, repairs the row to `"50.00"`, and updates audit metadata

### Requirement: Update configuration persistence and audit

A successful `PUT` MUST persist all requested changes atomically and respond `200` with the full configuration list in the same shape as `GET`. For each key whose normalized value changed, `actualizado_por_id` MUST be the acting admin id and `actualizado_en` the update timestamp. Unchanged values MUST keep their previous audit metadata, and a failed batch MUST leave every value and audit field unchanged.

#### Scenario: Multiple keys updated atomically

- **GIVEN** an authenticated `ADMIN`
- **WHEN** the admin updates `costo_envio` and `zona_entrega` with valid values
- **THEN** both values are persisted together, the response returns the full list with the new values, and both items show that admin as `actualizado_por` with a non-null timestamp

#### Scenario: Unchanged value preserves audit

- **GIVEN** `costo_envio` already equals `75.00` and was last updated by another admin
- **WHEN** an `ADMIN` sends `costo_envio = "75.00"`
- **THEN** the value and its previous `actualizado_por_id`, `actualizado_por` and `actualizado_en` remain unchanged

#### Scenario: Failed batch persists nothing

- **GIVEN** `zona_entrega` has an existing value
- **WHEN** an `ADMIN` sends a valid new `zona_entrega` together with an invalid `costo_envio`
- **THEN** the system responds `400` and neither the value nor the audit metadata of `zona_entrega` changes

### Requirement: Configuration applied immediately

Configuration values SHALL be read from persisted data on each request with no process restart or cache invalidation. Order creation and pre-checkout validation MUST use the current `costo_envio` configuration value, falling back to `50.00` when no readable value exists, and orders MUST keep the shipping cost stored at creation even if configuration changes later.

#### Scenario: Updated shipping cost used by pre-checkout

- **GIVEN** an `ADMIN` sets `costo_envio` to `75.00`
- **WHEN** a client validates cart items whose subtotal is `2500.00`
- **THEN** validation responds with `costo_envio = 75.00` and `total = 2575.00` without restarting the process

#### Scenario: Updated shipping cost used by order creation

- **GIVEN** an `ADMIN` sets `costo_envio` to `75.00`
- **WHEN** a client creates an order whose subtotal is `2500.00`
- **THEN** the order stores `costo_envio = 75.00` and `total = 2575.00`

#### Scenario: Existing order keeps its stored shipping cost

- **GIVEN** an order was created with `costo_envio = 50.00`
- **WHEN** an `ADMIN` changes `costo_envio` to `90.00`
- **THEN** reading that order still returns `costo_envio = 50.00` and its original total

#### Scenario: Missing or unreadable configuration falls back to default

- **GIVEN** there is no stored `costo_envio` row or its stored value is unreadable
- **WHEN** an order is created or validated
- **THEN** the shipping cost used is `50.00`

### Requirement: Admin configuration panel

The `/admin/configuracion` route SHALL be available only to `ADMIN` and MUST list every configuration key with a type-appropriate input, its current value and audit information when present. It MUST validate values client-side by type, send only changed keys on save, show loading and error feedback, and refresh values and audit after a successful save. Non-`ADMIN` users MUST see the 403 page.

#### Scenario: Admin opens the configuration panel

- **GIVEN** an authenticated `ADMIN`
- **WHEN** the admin opens `/admin/configuracion`
- **THEN** the page lists all recognized keys with their current values, inputs matching their `tipo`, and audit details for updated keys

#### Scenario: Invalid value blocked client-side

- **GIVEN** the configuration panel is loaded
- **WHEN** the admin enters a negative or non-numeric `costo_envio`
- **THEN** the page shows a field validation message and sends no update request

#### Scenario: Save sends only changed keys

- **GIVEN** the configuration panel is loaded
- **WHEN** the admin changes only `zona_entrega` and saves
- **THEN** the update request includes only the `zona_entrega` item and the page shows the persisted value and updated audit information

#### Scenario: Load or save failure shown

- **GIVEN** the configuration request fails
- **WHEN** the admin opens the panel or submits a change
- **THEN** the page shows an error alert with the mapped error message and does not display misleading saved data

#### Scenario: Non-admin denied

- **GIVEN** an authenticated `CLIENT`, `STOCK` or `PEDIDOS` user
- **WHEN** the user opens `/admin/configuracion`
- **THEN** the 403 page is shown and the configuration panel is not rendered
