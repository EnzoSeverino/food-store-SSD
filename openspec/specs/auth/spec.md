# auth Specification

## Purpose

Define el ciclo de vida completo de la sesi��n de un usuario �?"registro, login, emisi��n, rotaci��n y revocaci��n de tokens, rehidrataci��n y cierre de sesi��n�?" junto con los formularios de acceso que lo consumen en el SPA.

## Requirements

### Requirement: Registro de cliente con rol automǭtico

El sistema SHALL crear una cuenta a partir de `nombre`, `apellido`, `email` y `password`, normalizar el email a minǧsculas, persistir la contrase��a solo como hash bcrypt y asignar el rol `CLIENT` desde el servidor. La respuesta SHALL ser `201` con un par de tokens vǭlido.

#### Scenario: Registro exitoso
- **WHEN** un visitante env��a nombre, apellido, email no registrado y contrase��a de al menos 8 caracteres
- **THEN** recibe `201` con `access_token` y `refresh_token`, y el usuario persistido tiene exactamente el rol `CLIENT`

#### Scenario: Email ya registrado
- **WHEN** se intenta registrar un email que ya existe, sin importar mayǧsculas
- **THEN** recibe `409` con el envelope de error y no se crea un segundo usuario

#### Scenario: Contrase��a demasiado corta
- **WHEN** se env��a una contrase��a de menos de 8 caracteres
- **THEN** recibe `400` con una entrada en `errors` que identifica el campo `password`

#### Scenario: Intento de elegir el rol
- **WHEN** el cuerpo del registro incluye un campo de rol, por ejemplo `rol`
- **THEN** recibe `400` por campo desconocido y el usuario creado conserva solo el rol `CLIENT`

#### Scenario: Contrase��a nunca en claro
- **WHEN** se registra un usuario
- **THEN** el valor almacenado en la base es un hash verificable contra la contrase��a y distinto de ella

### Requirement: Login con respuesta indistinguible

El sistema SHALL autenticar con `email` y `password` y responder `200` con un access token y un refresh token. Un email inexistente y una contrase��a incorrecta MUST producir la misma respuesta `401`, sin revelar cuǭl fall��.

#### Scenario: Credenciales vǭlidas
- **WHEN** un usuario registrado env��a su email y contrase��a correctos
- **THEN** recibe `200` con `access_token`, `refresh_token`, `token_type` y `expires_in`

#### Scenario: Email inexistente
- **WHEN** se intenta login con un email que no estǭ registrado
- **THEN** recibe `401` con el mismo `detail` que una contrase��a incorrecta

#### Scenario: Contrase��a incorrecta
- **WHEN** se intenta login con un email registrado y una contrase��a equivocada
- **THEN** recibe `401` con el mismo `detail` que un email inexistente

#### Scenario: Usuario eliminado lógicamente
- **WHEN** se intenta login con el email de un usuario eliminado lógicamente (`deleted_at IS NOT NULL`), incluso con `activo = true` y contraseña correcta
- **THEN** recibe `401` con el mismo `detail` que credenciales inválidas y `WWW-Authenticate: Bearer`, sin emitir tokens

#### Scenario: Email en mayǧsculas
- **WHEN** se intenta login con el email del usuario escrito en mayǧsculas
- **THEN** la autenticaci��n se resuelve contra el email normalizado y el login procede

### Requirement: Contenido del access token

El access token SHALL firmarse con HS256 y MUST incluir el identificador del usuario (`sub`), su email (`email`), sus roles (`roles`), los claims estándar (`iat`, `jti`, `iss`, `aud`) y una expiración (`exp`) de 30 minutos desde la emisión. El refresh token MUST ser un valor opaco de 7 días de vigencia, sin datos del usuario embebidos.

#### Scenario: Claims del token
- **WHEN** se emite un access token para un usuario con rol `CLIENT`
- **THEN** el token decodificado contiene `sub` con el id del usuario, `email`, `roles` con `CLIENT`, `iat`, `jti` único, `iss`, `aud` y `exp` a 30 minutos

#### Scenario: Vigencia del refresh token
- **WHEN** se emite un refresh token
- **THEN** su expiraci��n registrada es de 7 d��as y el valor presentado al cliente no contiene claims legibles

### Requirement: Rotaci��n de refresh tokens

Un refresh token válido SHALL canjearse por un par nuevo en `POST /auth/refresh`, revocando el token presentado y emitiendo exactamente un reemplazo activo con nueva expiración de 7 días. Un token expirado o desconocido MUST responder `401` sin emitir tokens. Si la cuenta fue desactivada (`activo = false`), MUST responder `401` con `detail` "Cuenta desactivada" y cabecera `WWW-Authenticate: Bearer`, revirtiendo la rotación y sin emitir tokens.

#### Scenario: Rotaci��n exitosa
- **WHEN** se presenta un refresh token vigente y no revocado
- **THEN** recibe `200` con un access token nuevo y un refresh token nuevo, el token presentado queda revocado y permanece exactamente un refresh token activo (`revoked_at IS NULL`) para la rotación

#### Scenario: Cuenta desactivada en refresh
- **GIVEN** un refresh token vigente y no revocado emitido antes de desactivar la cuenta
- **WHEN** se presenta en `POST /auth/refresh` tras poner `activo = false`
- **THEN** recibe `401` con `detail` "Cuenta desactivada" y cabecera `WWW-Authenticate: Bearer`, sin emitir nuevos tokens y sin persistir la rotación

#### Scenario: Token expirado
- **WHEN** se presenta un refresh token cuya expiraci��n ya pas��
- **THEN** recibe `401` y no se emite ningǧn token

#### Scenario: Token desconocido
- **WHEN** se presenta un valor que no corresponde a ningǧn refresh token emitido
- **THEN** recibe `401` y no se modifica ningǧn token del usuario

### Requirement: Detecci��n de reuso de refresh token

Presentar un refresh token ya revocado SHALL tratarse como replay: el sistema MUST revocar todos los refresh tokens vigentes del usuario y responder `401`.

#### Scenario: Reuso tras rotaci��n
- **GIVEN** un refresh token que ya fue rotado
- **WHEN** se vuelve a presentar el token rotado
- **THEN** recibe `401` y todos los refresh tokens del usuario quedan revocados, incluido el ǧltimo emitido

#### Scenario: Sesi��n invǭlida tras el replay
- **GIVEN** un reuso de refresh token detectado
- **WHEN** el cliente intenta refrescar con el token mǭs reciente
- **THEN** recibe `401` y debe volver a autenticarse

### Requirement: Logout con revocaci��n

`POST /auth/logout` SHALL revocar el refresh token indicado para un usuario autenticado y responder `204`. El access token MUST seguir siendo aceptado hasta su expiraci��n natural.

#### Scenario: Logout exitoso
- **WHEN** un usuario autenticado env��a su refresh token vigente a logout
- **THEN** recibe `204` y ese refresh token queda revocado

#### Scenario: Refresh revocado no canjeable
- **GIVEN** un refresh token revocado por logout
- **WHEN** se presenta en el endpoint de refresh
- **THEN** recibe `401`

#### Scenario: Access token tras logout
- **GIVEN** un access token vigente al momento del logout
- **WHEN** se usa ese access token en una ruta protegida
- **THEN** la petici��n es aceptada hasta que el token expire

#### Scenario: Logout sin token de acceso
- **WHEN** se invoca logout sin credenciales de acceso
- **THEN** recibe `401` y no se revoca ningǧn token

### Requirement: Rehidrataci��n de sesi��n

`GET /auth/me` SHALL devolver los datos del usuario autenticado �?"id, nombre, apellido, email, roles y fecha de creaci��n�?" y MUST NOT exponer el hash de la contrase��a.

#### Scenario: Sesi��n vigente
- **WHEN** un usuario autenticado consulta `/auth/me`
- **THEN** recibe `200` con sus datos y la lista de roles vigentes

#### Scenario: Respuesta sin datos sensibles
- **WHEN** se consulta `/auth/me`
- **THEN** el cuerpo no contiene `password_hash` ni ningǧn hash de credencial

#### Scenario: Token invǭlido
- **WHEN** se consulta `/auth/me` con un token ausente, invǭlido o expirado
- **THEN** recibe `401`

### Requirement: Formulario de login

La pǭgina de login SHALL validar email y contrase��a antes de enviar, SHALL guardar tokens y usuario en el estado de sesi��n al autenticar y MUST mostrar un mensaje que no distinga si fall�� el email o la contrase��a.

#### Scenario: Login exitoso en la interfaz
- **WHEN** el usuario env��a credenciales vǭlidas desde el formulario
- **THEN** la sesi��n queda guardada con tokens y usuario, y la aplicaci��n navega fuera del login

#### Scenario: Credenciales invǭlidas en la interfaz
- **WHEN** el backend responde `401`
- **THEN** el formulario muestra un mensaje de credenciales invǭlidas sin indicar cuǭl campo fall��

#### Scenario: Validaci��n local
- **WHEN** el usuario intenta enviar el formulario con email vac��o o con formato invǭlido
- **THEN** se muestra el error asociado a ese campo y no se env��a la petici��n

#### Scenario: L��mite de intentos en la interfaz
- **WHEN** el backend responde `429`
- **THEN** el formulario informa que se debe esperar antes de reintentar y no deja la vista bloqueada

### Requirement: Formulario de registro

La pǭgina de registro SHALL recopilar nombre, apellido, email y contrase��a, SHALL mostrar los errores por campo que devuelve la API y MUST iniciar la sesi��n al completar el registro.

#### Scenario: Registro exitoso en la interfaz
- **WHEN** el usuario completa datos vǭlidos desde el formulario
- **THEN** la cuenta se crea, la sesi��n queda guardada y la aplicaci��n navega fuera del registro

#### Scenario: Email duplicado en la interfaz
- **WHEN** el backend responde `409` porque el email ya existe
- **THEN** el formulario muestra el mensaje de email ya registrado y conserva los datos ingresados

#### Scenario: Error de validaci��n por campo
- **WHEN** el backend responde `400` con `errors` por campo
- **THEN** cada mensaje se muestra junto al campo correspondiente

#### Scenario: Contrase��a corta en la interfaz
- **WHEN** el usuario ingresa una contrase��a de menos de 8 caracteres
- **THEN** el formulario muestra el requisito de longitud y no env��a la petici��n

### Requirement: Login rechazado para cuentas desactivadas

`POST /api/v1/auth/login` SHALL respond `403` with a `detail` identifying a deactivated account when the email belongs to a user whose `activo` is false and the password is correct, and MUST NOT issue tokens. A wrong password for a deactivated account MUST still respond with the same `401` as invalid credentials so the account state is not revealed. Once an account is deactivated (`activo = false`), any previously issued access token presented to protected routes (`get_current_user`) and any previously issued refresh token presented to `POST /api/v1/auth/refresh` MUST respond `401` with `detail` "Cuenta desactivada" and header `WWW-Authenticate: Bearer`.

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
