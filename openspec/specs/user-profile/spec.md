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

The system SHALL allow an authenticated user to update their own first name, last name, and email. The system MUST normalize email to lowercase, MUST reject unknown fields, and MUST keep roles unchanged. When the email effectively changes (`data.email != user.email`), the system MUST revoke all active refresh tokens of the user in the same transaction.

#### Scenario: Successful profile update
- **WHEN** an authenticated user submits valid first name, last name, and email values
- **THEN** the system persists the changes and returns `200` with the updated profile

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

The system SHALL allow an authenticated user to change their password only when the current password is correct. The new password MUST satisfy the password policy and MUST be stored only as a bcrypt hash. On success, the system MUST revoke all active refresh tokens of the user in the same transaction.

#### Scenario: Successful password change
- **WHEN** an authenticated user submits a correct current password and a valid new password
- **THEN** the system updates the stored password hash and returns a success response without exposing password values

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

The authenticated profile page SHALL show the current user's profile data and provide forms to edit profile data and change password. The UI MUST show loading, success, and error states and MUST keep the session user data in sync after a successful profile update.

#### Scenario: Profile page shows current data
- **WHEN** an authenticated user opens the profile page
- **THEN** the page shows their current first name, last name, and email

#### Scenario: Profile edit success feedback
- **WHEN** a profile update succeeds
- **THEN** the page shows a success confirmation and the displayed profile data reflects the saved values

#### Scenario: Profile edit validation feedback
- **WHEN** the profile update fails with validation or conflict errors
- **THEN** the page shows the relevant field or form error and keeps the entered values for correction

#### Scenario: Password change success feedback
- **WHEN** a password change succeeds
- **THEN** the page shows a success confirmation and clears the password form fields

#### Scenario: Password change error feedback
- **WHEN** the password change fails because the current password is incorrect or the new password is invalid
- **THEN** the page shows the relevant error and does not show a false success state
