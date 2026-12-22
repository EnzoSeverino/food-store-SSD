# Spec Delta

## ADDED Requirements

### Requirement: Login rechazado para cuentas desactivadas

`POST /api/v1/auth/login` SHALL respond `403` with a `detail` identifying a deactivated account when the email belongs to a user whose `activo` is false and the password is correct, and MUST NOT issue tokens. A wrong password for a deactivated account MUST still respond with the same `401` as invalid credentials so the account state is not revealed.

#### Scenario: Credenciales válidas de una cuenta desactivada
- **GIVEN** a registered user with `activo = false`
- **WHEN** the user submits the correct email and password
- **THEN** the system responds `403` with `detail` "Cuenta desactivada" and returns no access or refresh token

#### Scenario: Contraseña incorrecta de una cuenta desactivada
- **GIVEN** a registered user with `activo = false`
- **WHEN** the user submits the wrong password
- **THEN** the system responds `401` with the same `detail` as an invalid-credentials attempt and reveals nothing about the account state

#### Scenario: Login de cuenta activa sin cambios
- **GIVEN** a registered user with `activo = true`
- **WHEN** the user submits valid credentials
- **THEN** the system responds `200` with the access and refresh tokens

### Requirement: Mensaje de cuenta desactivada en el formulario de login

The login form SHALL display a specific deactivated-account message when the login endpoint responds `403`, distinct from the invalid-credentials message. On that response the client MUST NOT store a session, start a token renewal or navigate away.

#### Scenario: Respuesta 403 en el formulario
- **GIVEN** the login page loaded without a session
- **WHEN** the login request responds `403`
- **THEN** the form shows a deactivated-account message, no session is stored, and the user stays on the login page

#### Scenario: Mensaje distinto de credenciales inválidas
- **WHEN** the login request responds `401`
- **THEN** the form still shows the invalid-credentials message and not the deactivated-account message
