# ingredientes Specification

## Purpose

Define the observable behavior for the ingredient catalog, including allergen flagging, protected management by authorized staff, and safe soft-delete behavior.

## Requirements

### Requirement: Ingredient listing with allergen filter
The system SHALL expose `GET /api/v1/ingredientes` to authenticated users with role `STOCK` or `ADMIN`. The endpoint MUST return active (non-deleted) ingredients ordered deterministically and support pagination (`skip`, `limit`) and an optional `es_alergeno` boolean filter. Each item MUST include its identifier, name, and allergen flag.

#### Scenario: List active ingredients
- **WHEN** an authorized user requests `GET /api/v1/ingredientes` without `es_alergeno`
- **THEN** the system responds `200` with a paginated list of active ingredients and total count, excluding soft-deleted ingredients

#### Scenario: Filter allergens only
- **WHEN** an authorized user requests `GET /api/v1/ingredientes?es_alergeno=true`
- **THEN** the system responds `200` with only active ingredients whose allergen flag is true

### Requirement: Ingredient creation
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to create an ingredient with a required non-empty name and a required boolean allergen flag. Ingredient names MUST be unique among active ingredients using case-insensitive comparison.

#### Scenario: Create ingredient
- **WHEN** an authorized user submits a valid name and `es_alergeno` value
- **THEN** the system persists the ingredient and responds with the created ingredient including its identifier

#### Scenario: Duplicate active name rejected
- **WHEN** an authorized user submits a name that matches an existing active ingredient ignoring case
- **THEN** the system rejects the request with a validation/conflict error, does not create a duplicate, and returns the standard error envelope

#### Scenario: Invalid payload rejected
- **WHEN** an authorized user submits an ingredient with a missing/blank name or missing allergen flag
- **THEN** the system rejects the request with a `400` validation error in the standard envelope

### Requirement: Ingredient update
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to update an existing active ingredient's name and/or allergen flag. The updated name MUST remain unique among other active ingredients using case-insensitive comparison.

#### Scenario: Update ingredient
- **WHEN** an authorized user updates an active ingredient with a valid new name and/or allergen flag
- **THEN** the system persists the changes and responds with the updated ingredient

#### Scenario: Update name conflict rejected
- **WHEN** an authorized user updates an ingredient to a name that conflicts with another active ingredient ignoring case
- **THEN** the system rejects the request with a validation/conflict error and leaves the ingredient unchanged

#### Scenario: Update missing ingredient
- **WHEN** an authorized user attempts to update an ingredient that does not exist or is deleted
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Ingredient soft delete
The system SHALL soft-delete ingredients and MUST block deletion with `409 Conflict` (`type_slug = ingredient-in-use`) when the ingredient is associated with at least one active (non-deleted) product. Soft-deleted products MUST NOT block ingredient deletion. Soft-deleted ingredients MUST be excluded from default list/get reads, from product ingredient reads, and MUST NOT be available for new product associations. Existing historical order exclusion snapshots MUST remain resolvable.

#### Scenario: Soft delete unused ingredient
- **WHEN** an authorized user deletes an active ingredient that is not associated with any active product
- **THEN** the system marks it as deleted, responds `204`, and it no longer appears in default ingredient listings

#### Scenario: Delete blocked by active associated products
- **WHEN** an authorized user attempts to delete an active ingredient associated with at least one active product
- **THEN** the system responds `409` with `type = urn:foodstore:error:ingredient-in-use` and leaves the ingredient active

#### Scenario: Delete allowed when only soft-deleted products reference it
- **WHEN** an authorized user deletes an active ingredient referenced only by soft-deleted products
- **THEN** the system marks it as deleted and responds `204`

#### Scenario: Delete missing ingredient
- **WHEN** an authorized user attempts to delete an ingredient that does not exist or is already deleted
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Ingredient management authorization
All ingredient endpoints SHALL require authentication and MUST be restricted to users with role `STOCK` or `ADMIN`.

#### Scenario: Unauthenticated access denied
- **WHEN** a request without valid authentication calls any ingredient endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Insufficient role denied
- **WHEN** an authenticated user without `STOCK` or `ADMIN` role calls any ingredient endpoint
- **THEN** the system responds `403` with the standard error envelope
