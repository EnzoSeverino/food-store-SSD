# catalogo-productos Specification

## Purpose

Define the product catalog: how products, categories and ingredients relate, how the public browses and filters products, and how authorized staff manage the catalog without exposing unavailable or deleted data.

## Requirements

### Requirement: Public product listing
The system SHALL expose a public `GET /api/v1/productos` endpoint that returns a paginated collection (`items`, `total`, `skip`, `limit`) ordered deterministically by name and identifier. Anonymous and non-management requests MUST include only products with `disponible = true` and `deleted_at IS NULL`.

#### Scenario: Anonymous listing
- **WHEN** an unauthenticated client requests the catalog and available active products exist alongside unavailable or soft-deleted ones
- **THEN** the response contains only the available, non-deleted products with pagination totals matching that filtered set

#### Scenario: Empty catalog
- **WHEN** an unauthenticated client requests the catalog and no product is publicly visible
- **THEN** the response is `200` with an empty `items` list and `total` equal to zero

### Requirement: Category filter with descendants
The public product listing SHALL accept an optional `categoria` identifier and MUST return products associated with that category or with any of its active descendant categories. The category MUST exist and not be soft-deleted.

#### Scenario: Filter by parent category
- **WHEN** a client filters the catalog by a parent category while a product is associated only with one of its descendant subcategories
- **THEN** that product is included in the result

#### Scenario: Filter category excludes unrelated products
- **WHEN** a client filters the catalog by a category and another public product belongs only to a different category branch
- **THEN** the unrelated product is not included

#### Scenario: Unknown category filter
- **WHEN** a client filters by a category that does not exist or was soft-deleted
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Product name search
The public product listing SHALL accept an optional `busqueda` term and MUST match public products whose name contains the term using case-insensitive partial matching. The term MUST be treated as literal text, not as a SQL pattern.

#### Scenario: Case-insensitive partial match
- **WHEN** a client searches with a lowercase fragment of an available product name
- **THEN** the matching product is returned regardless of the stored casing

#### Scenario: Search combined with visibility
- **WHEN** a public search term matches one available product and one soft-deleted product
- **THEN** only the available, non-deleted product is returned

### Requirement: Price range filter
The public product listing SHALL accept optional inclusive `precio_min` and `precio_max` bounds and MUST return only products whose `precio_base` falls within the range. Bounds MUST be non-negative values with at most two decimals, and a minimum greater than the maximum MUST be rejected.

#### Scenario: Filter inside range
- **WHEN** a client requests the catalog with a minimum and maximum price
- **THEN** products with `precio_base` between both bounds inclusive are returned and products outside the range are excluded

#### Scenario: Inverted price range
- **WHEN** a client sends a `precio_min` greater than `precio_max`
- **THEN** the system responds `400` with a validation error for the price range

### Requirement: Allergen exclusion filter
The public product listing SHALL accept an optional comma-separated `excluir_alergenos` list of ingredient identifiers and MUST exclude any product that has at least one of those ingredients associated. A product without any of the listed ingredients MUST remain visible.

#### Scenario: Exclude products containing indicated ingredients
- **WHEN** a client requests `excluir_alergenos=1,3` and a public product has ingredient `3` associated
- **THEN** that product is not returned while public products without ingredients `1` or `3` remain

#### Scenario: Malformed allergen filter
- **WHEN** a client sends a non-numeric or non-positive value in `excluir_alergenos`
- **THEN** the system responds `400` with the standard validation envelope

### Requirement: Public allergen filter options
The system SHALL expose a public `GET /api/v1/productos/alergenos` endpoint returning the active ingredients marked as allergens with only `id` and `nombre`, ordered deterministically by name and identifier. Anonymous and authenticated clients MUST be able to read it; non-allergen and soft-deleted ingredients MUST be excluded.

#### Scenario: Public allergen options list
- **WHEN** an anonymous or `CLIENT` user requests `GET /api/v1/productos/alergenos` while active allergen, non-allergen and soft-deleted ingredients exist
- **THEN** the response contains only the active allergen ingredients, each with `id` and `nombre`

#### Scenario: Empty allergen options
- **WHEN** there are no active allergen ingredients
- **THEN** the system responds `200` with an empty list

### Requirement: Management catalog visibility
The listing and detail endpoints SHALL allow authenticated users with role `STOCK` or `ADMIN` to include unavailable products through `disponible` and soft-deleted products through `incluir_eliminados=true`. Management read responses MUST include `stock_cantidad`, while public responses MUST NOT expose it.

In addition, the system SHALL expose dedicated management read endpoints `GET /api/v1/gestion/productos` and `GET /api/v1/gestion/productos/{id}` requiring `STOCK` or `ADMIN` role (`401` when unauthenticated/expired, `403` for other roles) and always returning the management response schema. Management frontend views MUST consume these dedicated endpoints under separate query keys from public catalog reads. On `GET /api/v1/productos` and `GET /api/v1/productos/{id}`, requests **without** an `Authorization` header remain anonymous, while any request that includes an `Authorization` header with an invalid, expired, or deactivated user token MUST respond `401` with `WWW-Authenticate: Bearer` instead of silently downgrading to the public view.

#### Scenario: Manager lists unavailable and deleted products
- **WHEN** a `STOCK` or `ADMIN` user requests the catalog with `incluir_eliminados=true`
- **THEN** the response includes soft-deleted products with their management fields, including `stock_cantidad`

#### Scenario: Dedicated management endpoints return stock and reject non-managers
- **WHEN** a `STOCK` or `ADMIN` user requests `GET /api/v1/gestion/productos` or `GET /api/v1/gestion/productos/{id}`
- **THEN** the system responds `200` with management fields including `stock_cantidad`, while anonymous/expired requests receive `401` and `CLIENT`/`PEDIDOS` receive `403`

#### Scenario: Expired or invalid Authorization header on public catalog returns 401
- **WHEN** a request to `GET /api/v1/productos` or `GET /api/v1/productos/{id}` sends an invalid, expired, or deactivated user Bearer token
- **THEN** the system responds `401` with `WWW-Authenticate: Bearer` instead of returning a downgraded public `200` response

#### Scenario: Non-management user cannot broaden visibility
- **WHEN** an anonymous or `CLIENT` request includes `disponible=false` or `incluir_eliminados=true`
- **THEN** unavailable and soft-deleted products remain excluded and no stock quantity is exposed

### Requirement: Public product detail
The system SHALL expose a public `GET /api/v1/productos/{id}` endpoint returning `nombre`, `descripcion`, `precio_base`, `imagen_url`, `disponible`, a boolean `hay_stock` derived from `stock_cantidad > 0`, its categories and its active (non-deleted) ingredients with `es_alergeno` and `es_removible`. The response MUST NOT include the exact stock quantity. Editing an associated ingredient's name or `es_alergeno` MUST be reflected immediately in product detail responses, and soft-deleted ingredients MUST be excluded from product ingredient reads and removable exclusions as defense in depth.

#### Scenario: Detail of a public product
- **WHEN** a client requests the detail of an available non-deleted product with ingredients and categories
- **THEN** the response includes those categories and ingredients, each ingredient with its allergen flag, and reports stock only as the boolean `hay_stock`

#### Scenario: Detail of unavailable or deleted product
- **WHEN** a client requests a product that is unavailable or soft-deleted without management visibility
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Product creation
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to create a product through `POST /api/v1/productos` with required `nombre`, `descripcion`, `precio_base` and `imagen_url`, a non-negative integer `stock_cantidad` defaulting to zero, and `disponible` defaulting to true. `precio_base` MUST be greater than zero with at most two decimals.

#### Scenario: Create a valid product
- **WHEN** an authorized user submits valid product fields with a positive price and non-negative stock
- **THEN** the product is persisted with fixed-precision price and responds `201` with the created product

#### Scenario: Invalid price or stock rejected
- **WHEN** an authorized user submits a price of zero or negative, a price with more than two decimals, or a negative stock quantity
- **THEN** the system responds `400` with field-level errors and persists no product

#### Scenario: Unknown field rejected
- **WHEN** an authorized user submits a payload containing a field not allowed by the product schema
- **THEN** the system responds `400` with the standard error envelope

### Requirement: Product update
The system SHALL allow `STOCK` or `ADMIN` to update an active product through `PUT /api/v1/productos/{id}` with valid product data and optional replacement category and ingredient associations. Updating MUST NOT overwrite `stock_cantidad`, which changes only through the stock endpoint.

#### Scenario: Update product data
- **WHEN** an authorized user updates an active product's name, description, price, image or availability with valid values
- **THEN** the changes are persisted and the updated product is returned while its current stock quantity remains unchanged

#### Scenario: Update missing or deleted product
- **WHEN** an authorized user attempts to update a product that does not exist or was soft-deleted
- **THEN** the system responds `404` with the standard error envelope and leaves data unchanged

### Requirement: Product soft delete
The system SHALL allow `STOCK` or `ADMIN` to soft-delete a product through `DELETE /api/v1/productos/{id}` by setting its deletion timestamp. The row MUST be preserved, and the product MUST disappear from public listing, public detail and public category filters.

#### Scenario: Delete an active product
- **WHEN** an authorized user deletes an active product
- **THEN** the system responds `204`, keeps the row with a deletion timestamp, and the product no longer appears in public reads

#### Scenario: Delete missing or already deleted product
- **WHEN** an authorized user attempts to delete a product that does not exist or was already soft-deleted
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Category association replacement
The system SHALL allow `STOCK` or `ADMIN` to replace a product's categories through `PUT /api/v1/productos/{id}/categorias` using a list of `{categoria_id, es_principal}` entries. Referenced categories MUST exist and be active, duplicate identifiers MUST be rejected, and at most one entry MAY be principal; when the list is non-empty and none is marked principal, the first entry MUST become principal.

#### Scenario: Replace categories
- **WHEN** an authorized user submits a valid list of category associations for an active product
- **THEN** the previous associations are replaced atomically, with exactly one principal when the list is non-empty, and the product appears in the selected category filters

#### Scenario: Remove a category from a product
- **WHEN** an authorized user replaces associations omitting a previously associated category
- **THEN** the product stops appearing when filtering the catalog by that removed category

#### Scenario: Multiple principal categories rejected
- **WHEN** an authorized user marks two categories as principal in the same request
- **THEN** the system responds `400` with a validation error and leaves existing associations unchanged

#### Scenario: Inactive or unknown category rejected
- **WHEN** an association references a nonexistent or soft-deleted category
- **THEN** the system responds with a validation/not-found error and leaves existing associations unchanged

### Requirement: Ingredient association replacement
The system SHALL allow `STOCK` or `ADMIN` to replace a product's ingredients through `PUT /api/v1/productos/{id}/ingredientes` using a list of `{ingrediente_id, es_removible}` entries. Referenced ingredients MUST be active (non-deleted); duplicate identifiers MUST be rejected. Product ingredient queries and removable exclusion checks MUST exclude ingredients with `deleted_at IS NOT NULL` as defense in depth.

#### Scenario: Replace ingredients
- **WHEN** an authorized user submits a valid list of active ingredients for an active product
- **THEN** the previous associations are replaced atomically and the product detail exposes the new ingredients with their allergen and removable flags

#### Scenario: Soft-deleted ingredient rejected for association
- **WHEN** an authorized user includes a soft-deleted ingredient
- **THEN** the system rejects the request without changing the product's existing associations

#### Scenario: Ingredient updates reflect on associated products
- **WHEN** an authorized user updates the name or `es_alergeno` flag of an ingredient associated with a product
- **THEN** subsequent product detail reads expose the updated name and `es_alergeno` flag

### Requirement: Catalog management authorization
All product mutations and association endpoints SHALL require authentication and MUST be restricted to users with role `STOCK` or `ADMIN`. Public listing and public detail SHALL remain accessible without authentication.

#### Scenario: Unauthenticated mutation denied
- **WHEN** a request without valid authentication calls any product create, update, delete, availability, stock or association endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Insufficient role denied
- **WHEN** an authenticated user without `STOCK` or `ADMIN` role calls any product mutation or association endpoint
- **THEN** the system responds `403` with the standard error envelope

#### Scenario: Management role allowed
- **WHEN** an authenticated user with role `STOCK` or `ADMIN` calls a product mutation endpoint with valid data
- **THEN** the system authorizes the request and performs the operation
