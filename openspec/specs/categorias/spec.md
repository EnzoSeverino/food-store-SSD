# categorias Specification

## Purpose

Define the observable behavior for hierarchical product categories, including public tree browsing and protected management by authorized staff.

## Requirements

### Requirement: Public category tree
The system SHALL expose a public endpoint at `/api/v1/categorias` that returns the full category hierarchy as a nested tree. Each node MUST include its identifier, name, parent reference (null for roots), and a `subcategories` collection containing its child nodes recursively. Root categories SHALL appear as top-level nodes.

#### Scenario: Anonymous client lists categories
- **WHEN** an unauthenticated client requests `GET /api/v1/categorias` and active categories exist with parent-child relationships
- **THEN** the system responds `200` with the complete nested tree, including root nodes and all descendant levels

#### Scenario: Soft-deleted categories are hidden
- **WHEN** a category has been soft-deleted
- **THEN** it does not appear in the public tree and it is not returned as a child node

### Requirement: Category creation
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to create a category with a required name and an optional parent category. A category with no parent MUST be created as a root category.

#### Scenario: Create a root category
- **WHEN** an authorized user creates a category with a valid name and no parent
- **THEN** the system persists the category as a root node and returns the created category

#### Scenario: Create a subcategory
- **WHEN** an authorized user creates a category with a valid name and a parent that exists and is not deleted
- **THEN** the system persists the category as a child of that parent and returns the created category

#### Scenario: Duplicate name at the same level
- **WHEN** an authorized user creates a category whose name matches an existing non-deleted category with the same parent (or both are roots)
- **THEN** the system rejects the request with a validation error and does not create a duplicate

#### Scenario: Missing parent
- **WHEN** an authorized user creates a category referencing a parent that does not exist or is deleted
- **THEN** the system rejects the request with a not-found or validation error and does not create the category

### Requirement: Category update
The system SHALL allow an authenticated user with role `STOCK` or `ADMIN` to update a category's name and/or parent. The system MUST reject updates that would make a category its own parent or that would create a cycle in the hierarchy.

#### Scenario: Update name and parent
- **WHEN** an authorized user updates an existing category with a valid new name and/or a valid new parent
- **THEN** the system persists the changes and returns the updated category

#### Scenario: Self-parent rejected
- **WHEN** an authorized user attempts to set a category's parent to itself
- **THEN** the system rejects the request with a validation error and leaves the category unchanged

#### Scenario: Cycle rejected
- **WHEN** an authorized user attempts to move a category under one of its own descendants
- **THEN** the system rejects the request with a validation error and leaves the hierarchy unchanged

#### Scenario: Duplicate name after update
- **WHEN** an authorized user updates a category so its name conflicts with another non-deleted sibling at the same level
- **THEN** the system rejects the request with a validation error and leaves the category unchanged

### Requirement: Category deletion safeguards
The system SHALL soft-delete categories and MUST prevent deletion when the category has active associated products or when it has active child categories. Soft-deleted categories MUST be excluded from default reads.

#### Scenario: Delete an unused category
- **WHEN** an authorized user deletes a category that has no active associated products and no active child categories
- **THEN** the system marks the category as deleted and it no longer appears in the public tree or default management reads

#### Scenario: Delete blocked by active products
- **WHEN** an authorized user attempts to delete a category that has active associated products
- **THEN** the system rejects the request with a conflict error explaining that products must be reassigned first and the category remains active

#### Scenario: Delete blocked by active children
- **WHEN** an authorized user attempts to delete a category that has active child categories
- **THEN** the system rejects the request with a conflict error explaining that child categories must be reassigned or removed first and the category remains active

### Requirement: Category management authorization
Mutating category endpoints SHALL require authentication and MUST be restricted to users with role `STOCK` or `ADMIN`. The public tree endpoint SHALL remain accessible without authentication.

#### Scenario: Unauthenticated mutation denied
- **WHEN** a request without valid authentication calls a category create, update, or delete endpoint
- **THEN** the system responds `401` with the standard error envelope

#### Scenario: Insufficient role denied
- **WHEN** an authenticated user without `STOCK` or `ADMIN` role calls a category create, update, or delete endpoint
- **THEN** the system responds `403` with the standard error envelope

#### Scenario: Allowed management role
- **WHEN** an authenticated user with role `STOCK` or `ADMIN` calls a category mutation endpoint with valid data
- **THEN** the system authorizes the request and performs the operation
