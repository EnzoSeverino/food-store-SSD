# user-profile Specification

## Purpose

Allows an authenticated user to view and maintain their own profile data and password without exposing sensitive credentials.

## Requirements

### Requirement: View own profile

The system SHALL allow an authenticated user to retrieve their own profile, including id, first name, last name, email, roles, and creation date. The response MUST NOT include password hashes or other credential secrets.

#### Scenario: Authenticated profile view
- **WHEN** an authenticated user requests their own profile
- **THEN** the system returns `200` with that user's profile data and roles

#### Scenario: No credential secrets exposed
- **WHEN** a profile response is returned
- **THEN** the response does not contain `password_hash` or any password value

#### Scenario: Unauthenticated profile view
- **WHEN** a request for the own profile has no valid access token
- **THEN** the system returns `401`

### Requirement: Update own profile data

The system SHALL allow an authenticated user to update their own first name, last name, and email. The system MUST normalize email to lowercase, MUST reject unknown fields, and MUST keep roles unchanged. When the email effectively changes (`data.email != user.email`), the system MUST require and verify `current_password` (returning `400` with field error on `body.current_password` if missing or incorrect), MUST revoke all active refresh tokens of the user in the same transaction, and MUST issue a new `HttpOnly` refresh cookie for the current session so the active tab remains signed in while other sessions are invalidated.

#### Scenario: Successful profile update
- **WHEN** an authenticated user submits valid first name, last name, and unchanged email values
- **THEN** the system persists the changes and returns `200` with the updated profile without requiring `current_password` or rotating the refresh cookie

#### Scenario: Successful email change with current password
- **WHEN** an authenticated user submits a new email together with their correct `current_password`
- **THEN** the system persists the email, revokes all previously active refresh tokens, issues a new `HttpOnly` refresh cookie for the current session, and returns `200`

#### Scenario: Email change missing or wrong current password
- **WHEN** an authenticated user changes their email without providing `current_password` or with an incorrect `current_password`
- **THEN** the system returns `400` with a field-level error on `body.current_password` and does not update the profile or revoke tokens

#### Scenario: Email normalized on update
- **WHEN** an authenticated user submits an email containing uppercase letters
- **THEN** the stored and returned email is lowercase

#### Scenario: Duplicate email rejected
- **WHEN** an authenticated user submits an email already used by another user
- **THEN** the system returns `409` and does not change the stored profile

#### Scenario: Invalid profile data
- **WHEN** an authenticated user submits a missing required field, an invalid email, or a name outside the accepted length
- **THEN** the system returns `400` with field-level validation errors

#### Scenario: Role change not accepted
- **WHEN** a profile update request includes a role or other unknown field
- **THEN** the system returns `400` and does not change roles

### Requirement: Change own password with current-password verification

The system SHALL allow an authenticated user to change their password only when the current password is correct. The new password MUST satisfy the password policy and MUST be stored only as a bcrypt hash. On success, the system MUST revoke all active refresh tokens of the user in the same transaction and MUST issue a new `HttpOnly` refresh cookie for the current session (invalidating all other sessions without logging out the active tab).

#### Scenario: Successful password change
- **WHEN** an authenticated user submits a correct current password and a valid new password
- **THEN** the system updates the stored password hash, revokes previous refresh tokens, sets a new `HttpOnly` refresh cookie for the current session, and returns `204` without exposing password values

#### Scenario: Incorrect current password
- **WHEN** an authenticated user submits an incorrect current password
- **THEN** the system returns `400` with a field-level error for the current password and keeps the existing password

#### Scenario: Invalid new password
- **WHEN** an authenticated user submits a new password that does not satisfy the password policy
- **THEN** the system returns `400` with a field-level error for the new password

#### Scenario: Password stored as hash
- **WHEN** a password change succeeds
- **THEN** the stored value is a bcrypt hash different from the new password plain text

### Requirement: Profile management UI

The authenticated profile page SHALL show the current user's profile data and provide forms to edit profile data and change password. The profile edit form SHALL conditionally display and require a current-password field when the entered email differs from the saved email. The password form MUST reset cleanly via a monotonic counter only after a successful change (without resetting prematurely on a second consecutive attempt).

#### Scenario: Profile page shows current data
- **WHEN** an authenticated user opens the profile page
- **THEN** the page shows their current first name, last name, and email

#### Scenario: Profile edit success feedback
- **WHEN** a profile update succeeds
- **THEN** the page shows a success confirmation and the displayed profile data reflects the saved values

#### Scenario: Conditional current password field on email change
- **WHEN** the user modifies the email in the profile edit form
- **THEN** a current-password input appears and is required before submitting the update

#### Scenario: Profile edit validation feedback
- **WHEN** the profile update fails with validation or conflict errors
- **THEN** the page shows the relevant field or form error and keeps the entered values for correction

#### Scenario: Password change success feedback
- **WHEN** a password change succeeds
- **THEN** the page shows a success confirmation and clears the password form fields

#### Scenario: Password change error feedback
- **WHEN** the password change fails because the current password is incorrect or the new password is invalid
- **THEN** the page shows the relevant error and does not show a false success state
