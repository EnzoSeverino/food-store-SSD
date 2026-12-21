# direcciones Specification

## Purpose

Allows an authenticated client to manage their own delivery addresses and select a default address for checkout.

## Requirements

### Requirement: List own delivery addresses

The system SHALL allow an authenticated user to list only their own delivery addresses. Each address in the response MUST include its identifier, address fields, and whether it is the default address.

#### Scenario: Authenticated user lists addresses
- **WHEN** an authenticated user requests their delivery addresses
- **THEN** the system returns `200` with the addresses that belong to that user

#### Scenario: No cross-user address exposure
- **WHEN** an authenticated user requests their delivery addresses
- **THEN** the response does not include addresses owned by any other user

#### Scenario: Unauthenticated address list
- **WHEN** a request to list delivery addresses has no valid access token
- **THEN** the system returns `401`

### Requirement: Create a delivery address

The system SHALL allow an authenticated user to create a delivery address with street, street number, city, and postal code, and MAY accept an optional apartment or unit. The new address MUST be associated with the authenticated user.

#### Scenario: First address becomes default
- **WHEN** an authenticated user creates their first valid delivery address
- **THEN** the system stores the address for that user and marks it as the default address

#### Scenario: Additional address does not override default
- **WHEN** an authenticated user who already has a default address creates another valid delivery address
- **THEN** the system stores the new address as non-default and keeps the existing default address unchanged

#### Scenario: Invalid address data
- **WHEN** an authenticated user submits an address missing a required field or containing an invalid field value
- **THEN** the system returns `400` with field-level validation errors and does not create the address

### Requirement: Update a delivery address

The system SHALL allow an authenticated user to update the fields of an address they own. The system MUST reject updates that target an address not owned by the authenticated user.

#### Scenario: Successful address update
- **WHEN** an authenticated user updates one of their own addresses with valid data
- **THEN** the system persists the changes and returns the updated address

#### Scenario: Update non-owned address
- **WHEN** an authenticated user attempts to update an address that belongs to another user
- **THEN** the system returns `404` and does not change any address

#### Scenario: Invalid address update
- **WHEN** an authenticated user updates their own address with invalid data
- **THEN** the system returns `400` with field-level validation errors and does not persist the change

### Requirement: Delete a delivery address

The system SHALL allow an authenticated user to delete an address they own. Deleting a non-owned address MUST be treated as not found.

#### Scenario: Delete a non-default address
- **WHEN** an authenticated user deletes one of their own non-default addresses
- **THEN** the system removes that address and keeps the current default address unchanged

#### Scenario: Delete the default address when another exists
- **WHEN** an authenticated user deletes their default address and they own at least one other address
- **THEN** the system removes the deleted address and marks exactly one remaining owned address as default

#### Scenario: Delete the only address
- **WHEN** an authenticated user deletes their only address
- **THEN** the system removes it and the user has no default address

#### Scenario: Delete non-owned address
- **WHEN** an authenticated user attempts to delete an address that belongs to another user
- **THEN** the system returns `404` and does not delete any address

### Requirement: Set a default delivery address

The system SHALL allow an authenticated user to mark one of their own addresses as the default. The system MUST ensure at most one address is default per user at a time.

#### Scenario: Set default address
- **WHEN** an authenticated user marks one of their own non-default addresses as default
- **THEN** the selected address becomes default and any previously default address for that user becomes non-default

#### Scenario: Set default on non-owned address
- **WHEN** an authenticated user attempts to mark an address owned by another user as default
- **THEN** the system returns `404` and does not change default-address state

#### Scenario: Set default when already default
- **WHEN** an authenticated user marks their current default address as default again
- **THEN** the system returns a successful response and that address remains the only default address

### Requirement: Address ownership enforcement

The system SHALL determine the address owner from the authenticated identity and MUST NOT allow access to or mutation of another user's addresses. For any address lookup by identifier that is not owned by the authenticated user, the system MUST respond as not found.

#### Scenario: Ownership based on authenticated identity
- **WHEN** an authenticated user performs any address read or write operation
- **THEN** the system scopes the operation to addresses owned by that authenticated user

#### Scenario: No ownership by client-supplied user identifier
- **WHEN** a request attempts to target addresses using a user identifier supplied by the client
- **THEN** the system does not use that client-supplied identifier to select or authorize address data

### Requirement: My addresses management UI

The authenticated "Mis direcciones" page SHALL let a user view their saved addresses, create a new address, edit an existing address, delete an address, and mark an address as default. The UI MUST show loading, empty, success, and error states.

#### Scenario: View saved addresses
- **WHEN** an authenticated user opens the "Mis direcciones" page
- **THEN** the page shows their saved addresses and indicates which address is the default

#### Scenario: Empty addresses state
- **WHEN** an authenticated user with no saved addresses opens the "Mis direcciones" page
- **THEN** the page shows an empty state and an action to add an address

#### Scenario: Create address from UI
- **WHEN** an authenticated user submits a valid new address from the page
- **THEN** the page shows a success confirmation and the saved address appears in the list with correct default status

#### Scenario: Update or delete address from UI
- **WHEN** an authenticated user saves changes to an address or deletes an address
- **THEN** the page reflects the updated list and default indicator without a full page reload

#### Scenario: Address form validation feedback
- **WHEN** an address create or update fails with validation errors
- **THEN** the page shows the relevant field or form errors and keeps the entered values for correction
