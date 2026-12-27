# auth Specification

## Purpose

Define el ciclo de vida completo de la sesión de un usuario —registro, login, emisión, rotación y revocación de tokens, rehidratación y cierre de sesión— junto con los formularios de acceso que lo consumen en el SPA.

## Requirements

### Requirement: Registro de cliente con rol automático

El sistema SHALL crear una cuenta a partir de `nombre`, `apellido`, `email` y `password`, normalizar el email a minúsculas, persistir la contraseña solo como hash bcrypt y asignar el rol `CLIENT` desde el servidor. La respuesta SHALL ser `201` con `access_token`, `token_type` y `expires_in` en el cuerpo JSON (sin `refresh_token`) y SHALL emitir el `refresh_token` exclusivamente mediante una cookie `HttpOnly` (`Set-Cookie`).

#### Scenario: Registro exitoso
- **WHEN** un visitante envía nombre, apellido, email no registrado y contraseña de al menos 8 caracteres y hasta 72 bytes UTF-8
- **THEN** recibe `201` con `access_token`, `token_type` y `expires_in` (sin `refresh_token` en el JSON), la cookie `HttpOnly` `refresh_token` con `Path=/api/v1/auth`, y el usuario persistido tiene exactamente el rol `CLIENT`

#### Scenario: Email ya registrado
- **WHEN** se intenta registrar un email que ya existe, sin importar mayúsculas
- **THEN** recibe `409` con el envelope de error y no se crea un segundo usuario

#### Scenario: Contraseña demasiado corta
- **WHEN** se envía una contraseña de menos de 8 caracteres
- **THEN** recibe `400` con una entrada en `errors` que identifica el campo `password`

#### Scenario: Contraseña supera el límite bcrypt
- **WHEN** se envía una contraseña que supera los 72 bytes en UTF-8
- **THEN** recibe `400` con una entrada en `errors` que identifica el campo `password`

#### Scenario: Intento de elegir el rol
- **WHEN** el cuerpo del registro incluye un campo de rol, por ejemplo `rol`
- **THEN** recibe `400` por campo desconocido y el usuario creado conserva solo el rol `CLIENT`

#### Scenario: Contraseña nunca en claro
- **WHEN** se registra un usuario
- **THEN** el valor almacenado en la base es un hash verificable contra la contraseña y distinto de ella

### Requirement: Login con respuesta indistinguible

El sistema SHALL autenticar con `email` y `password` y responder `200` con `access_token`, `token_type` y `expires_in` en JSON (sin `refresh_token`), emitiendo el `refresh_token` exclusivamente en una cookie `HttpOnly`. Un email inexistente y una contraseña incorrecta MUST producir la misma respuesta `401`, sin revelar cuál falló.

#### Scenario: Credenciales válidas
- **WHEN** un usuario registrado envía su email y contraseña correctos
- **THEN** recibe `200` con `access_token`, `token_type` y `expires_in` (sin `refresh_token` en el cuerpo) y `Set-Cookie` con `refresh_token` `HttpOnly`

#### Scenario: Email inexistente
- **WHEN** se intenta login con un email que no está registrado
- **THEN** recibe `401` con el mismo `detail` que una contraseña incorrecta

#### Scenario: Contraseña incorrecta
- **WHEN** se intenta login con un email registrado y una contraseña equivocada
- **THEN** recibe `401` con el mismo `detail` que un email inexistente

#### Scenario: Usuario eliminado lógicamente
- **WHEN** se intenta login con el email de un usuario eliminado lógicamente (`deleted_at IS NOT NULL`), incluso con `activo = true` y contraseña correcta
- **THEN** recibe `401` con el mismo `detail` que credenciales inválidas y `WWW-Authenticate: Bearer`, sin emitir tokens ni cookie

#### Scenario: Email en mayúsculas
- **WHEN** se intenta login con el email del usuario escrito en mayúsculas
- **THEN** la autenticación se resuelve contra el email normalizado y el login procede

### Requirement: Contenido del access token y cookie de refresh

El access token SHALL firmarse con HS256 y MUST incluir el identificador del usuario (`sub`), su email (`email`), sus roles (`roles`), los claims estándar (`iat`, `jti`, `iss`, `aud`) y una expiración (`exp`) de 30 minutos desde la emisión. El refresh token MUST ser un valor opaco de 7 días de vigencia, sin datos del usuario embebidos, transportado exclusivamente en una cookie `HttpOnly` con `Path=/api/v1/auth`, `Max-Age=604800`, `SameSite` configurable (`lax` por defecto, `strict` o `none`) y `Secure` configurable (`true` por defecto en `staging`/`production`). Cuando `SameSite=none`, `Secure` MUST ser `true`. `CORS_ORIGINS` MUST NOT contener `*` cuando `allow_credentials=True`.

#### Scenario: Claims del token
- **WHEN** se emite un access token para un usuario con rol `CLIENT`
- **THEN** el token decodificado contiene `sub` con el id del usuario, `email`, `roles` con `CLIENT`, `iat`, `jti` único, `iss`, `aud` y `exp` a 30 minutos

#### Scenario: Vigencia y atributos de la cookie de refresh
- **WHEN** se emite un refresh token
- **THEN** su expiración registrada es de 7 días, el valor no contiene claims legibles, no se incluye en el cuerpo JSON y la cabecera `Set-Cookie` declara `HttpOnly`, `Path=/api/v1/auth`, `Max-Age=604800` y `SameSite` configurado

### Requirement: Rotación de refresh tokens

`POST /auth/refresh` SHALL leer el refresh token exclusivamente desde la cookie `HttpOnly` (sin body JSON obligatorio) y MUST validar el origen (`Origin`, o `Referer` si falta `Origin`) contra `CORS_ORIGINS`, respondiendo `403` si llega un origen no permitido. Un refresh token válido SHALL canjearse por un access token nuevo en JSON y una nueva cookie `HttpOnly`, revocando el token presentado y emitiendo exactamente un reemplazo activo con nueva expiración de 7 días. Un token ausente, expirado o desconocido MUST responder `401` sin emitir tokens. Si la cuenta fue desactivada (`activo = false`), MUST responder `401` con `detail` "Cuenta desactivada" y cabecera `WWW-Authenticate: Bearer`, revirtiendo la rotación y sin emitir tokens.

#### Scenario: Rotación exitosa
- **WHEN** se envía `POST /auth/refresh` con una cookie `refresh_token` vigente y no revocada
- **THEN** recibe `200` con un `access_token` nuevo en JSON (sin `refresh_token`) y una nueva cookie `HttpOnly` `refresh_token`, el token presentado queda revocado y permanece exactamente un refresh token activo (`revoked_at IS NULL`) para la rotación

#### Scenario: Origen no permitido en refresh
- **WHEN** se envía `POST /auth/refresh` con cabecera `Origin` o `Referer` fuera de `CORS_ORIGINS`
- **THEN** recibe `403` y no se rota ningún token ni se emite cookie

#### Scenario: Cuenta desactivada en refresh
- **GIVEN** una cookie `refresh_token` vigente y no revocada emitida antes de desactivar la cuenta
- **WHEN** se presenta en `POST /auth/refresh` tras poner `activo = false`
- **THEN** recibe `401` con `detail` "Cuenta desactivada" y cabecera `WWW-Authenticate: Bearer`, sin emitir nuevos tokens y sin persistir la rotación

#### Scenario: Cookie ausente o token expirado
- **WHEN** se envía `POST /auth/refresh` sin cookie `refresh_token` o con un token cuya expiración ya pasó
- **THEN** recibe `401` y no se emite ningún token

#### Scenario: Token desconocido
- **WHEN** se presenta en cookie un valor que no corresponde a ningún refresh token emitido
- **THEN** recibe `401` y no se modifica ningún token del usuario

### Requirement: Detección de reuso de refresh token

Presentar un refresh token ya revocado SHALL tratarse como replay: el sistema MUST revocar todos los refresh tokens vigentes del usuario y responder `401`.

#### Scenario: Reuso tras rotación
- **GIVEN** un refresh token que ya fue rotado
- **WHEN** se vuelve a presentar el token rotado en la cookie de `POST /auth/refresh`
- **THEN** recibe `401` y todos los refresh tokens del usuario quedan revocados, incluido el último emitido

#### Scenario: Sesión inválida tras el replay
- **GIVEN** un reuso de refresh token detectado
- **WHEN** el cliente intenta refrescar con el token más reciente
- **THEN** recibe `401` y debe volver a autenticarse

### Requirement: Logout con revocación

`POST /auth/logout` SHALL exigir access token válido, MUST validar el origen (`Origin`/`Referer`) contra `CORS_ORIGINS` (respondiendo `403` si no está permitido), SHALL revocar el refresh token leído desde la cookie `HttpOnly` cuando esté presente y pertenezca al usuario autenticado, SHALL expirar/limpiar la cookie `HttpOnly` (`Set-Cookie`) y responder `204`. El access token MUST seguir siendo aceptado hasta su expiración natural.

#### Scenario: Logout exitoso
- **WHEN** un usuario autenticado invoca `POST /auth/logout` con su cookie `refresh_token` vigente
- **THEN** recibe `204`, ese refresh token queda revocado y la respuesta limpia la cookie `refresh_token`

#### Scenario: Refresh revocado no canjeable
- **GIVEN** un refresh token revocado por logout
- **WHEN** se presenta en `POST /auth/refresh`
- **THEN** recibe `401`

#### Scenario: Access token tras logout
- **GIVEN** un access token vigente al momento del logout
- **WHEN** se usa ese access token en una ruta protegida
- **THEN** la petición es aceptada hasta que el token expire

#### Scenario: Logout sin token de acceso
- **WHEN** se invoca logout sin credenciales de acceso
- **THEN** recibe `401` y no se revoca ningún token

### Requirement: Rehidratación de sesión

`GET /auth/me` SHALL devolver los datos del usuario autenticado —id, nombre, apellido, email, roles y fecha de creación— y MUST NOT exponer el hash de la contraseña.

#### Scenario: Sesión vigente
- **WHEN** un usuario autenticado consulta `/auth/me`
- **THEN** recibe `200` con sus datos y la lista de roles vigentes

#### Scenario: Respuesta sin datos sensibles
- **WHEN** se consulta `/auth/me`
- **THEN** el cuerpo no contiene `password_hash` ni ningún hash de credencial

#### Scenario: Token inválido
- **WHEN** se consulta `/auth/me` con un token ausente, inválido o expirado
- **THEN** recibe `401`

### Requirement: Formulario de login

La página de login SHALL validar email y contraseña antes de enviar, SHALL guardar `accessToken` y usuario en memoria al autenticar (el refresh token viaja por cookie `HttpOnly`) y MUST mostrar un mensaje que no distinga si falló el email o la contraseña.

#### Scenario: Login exitoso en la interfaz
- **WHEN** el usuario envía credenciales válidas desde el formulario
- **THEN** la sesión queda guardada en memoria con `accessToken` y usuario, y la aplicación navega fuera del login

#### Scenario: Credenciales inválidas en la interfaz
- **WHEN** el backend responde `401`
- **THEN** el formulario muestra un mensaje de credenciales inválidas sin indicar cuál campo falló

#### Scenario: Validación local
- **WHEN** el usuario intenta enviar el formulario con email vacío o con formato inválido
- **THEN** se muestra el error asociado a ese campo y no se envía la petición

#### Scenario: Límite de intentos en la interfaz
- **WHEN** el backend responde `429`
- **THEN** el formulario informa que se debe esperar antes de reintentar y no deja la vista bloqueada

### Requirement: Formulario de registro

La página de registro SHALL recopilar nombre, apellido, email y contraseña, SHALL validar mínimo 8 caracteres y máximo 72 bytes UTF-8 en la contraseña, SHALL mostrar los errores por campo que devuelve la API y MUST iniciar la sesión en memoria al completar el registro.

#### Scenario: Registro exitoso en la interfaz
- **WHEN** el usuario completa datos válidos desde el formulario
- **THEN** la cuenta se crea, la sesión queda guardada en memoria y la aplicación navega fuera del registro

#### Scenario: Email duplicado en la interfaz
- **WHEN** el backend responde `409` porque el email ya existe
- **THEN** el formulario muestra el mensaje de email ya registrado y conserva los datos ingresados

#### Scenario: Error de validación por campo
- **WHEN** el backend responde `400` con `errors` por campo
- **THEN** cada mensaje se muestra junto al campo correspondiente

#### Scenario: Contraseña corta o mayor a 72 bytes en la interfaz
- **WHEN** el usuario ingresa una contraseña de menos de 8 caracteres o mayor a 72 bytes en UTF-8
- **THEN** el formulario muestra el error correspondiente y no envía la petición

### Requirement: Login rechazado para cuentas desactivadas

`POST /api/v1/auth/login` SHALL respond `403` with a `detail` identifying a deactivated account when the email belongs to a user whose `activo` is false and the password is correct, and MUST NOT issue tokens or cookies. A wrong password for a deactivated account MUST still respond with the same `401` as invalid credentials so the account state is not revealed. Once an account is deactivated (`activo = false`), any previously issued access token presented to protected routes (`get_current_user`) and any previously issued refresh token presented to `POST /api/v1/auth/refresh` MUST respond `401` with `detail` "Cuenta desactivada" and header `WWW-Authenticate: Bearer`.

#### Scenario: Credenciales válidas de una cuenta desactivada
- **GIVEN** a registered user with `activo = false`
- **WHEN** the user submits the correct email and password
- **THEN** the system responds `403` with `detail` "Cuenta desactivada" and returns no access token or refresh cookie

#### Scenario: Contraseña incorrecta de una cuenta desactivada
- **GIVEN** a registered user with `activo = false`
- **WHEN** the user submits the wrong password
- **THEN** the system responds `401` with the same `detail` as an invalid-credentials attempt and reveals nothing about the account state

#### Scenario: Login de cuenta activa sin cambios
- **GIVEN** a registered user with `activo = true`
- **WHEN** the user submits valid credentials
- **THEN** the system responds `200` with `access_token` in JSON and the `HttpOnly` refresh cookie

### Requirement: Mensaje de cuenta desactivada en el formulario de login

The login form SHALL display a specific deactivated-account message when the login endpoint responds `403`, distinct from the invalid-credentials message. On that response the client MUST NOT store a session, start a token renewal, show a contradicting global toast, or navigate away.

#### Scenario: Respuesta 403 en el formulario
- **GIVEN** the login page loaded without a session
- **WHEN** the login request responds `403`
- **THEN** the form shows a deactivated-account message, no session is stored, no global toast is triggered, and the user stays on the login page

#### Scenario: Mensaje distinto de credenciales inválidas
- **WHEN** the login request responds `401`
- **THEN** the form still shows the invalid-credentials message and not the deactivated-account message

### Requirement: Login con Google (Google Identity Services)

El sistema SHALL exponer `POST /api/v1/auth/google` aceptando `{ credential: string }` (`BaseSchema(extra="forbid")`). Cuando `GOOGLE_CLIENT_ID` no esté configurado, el endpoint MUST responder `503 Service Unavailable`. Cuando esté configurado, SHALL validar el ID Token usando `google-auth` (`aud == GOOGLE_CLIENT_ID` y `email_verified === true`); un token inválido, expirado o sin email verificado MUST responder `401` (`type_slug = invalid-google-token`).

Al resolver la identidad por `google_sub` o `email` normalizado (incluyendo eliminados para no resucitar cuentas borradas):
- Si la cuenta encontrada está eliminada lógicamente (`deleted_at IS NOT NULL`), MUST responder `401`.
- Si la cuenta encontrada está desactivada (`activo = false`), MUST responder `403` con `detail` `"Cuenta desactivada"`.
- Si existe una cuenta local activa con el mismo email verificado y sin `google_sub`, SHALL vincularla automáticamente guardando `google_sub` (conservando su contraseña local).
- Si existe una cuenta con ese email vinculada a otro `google_sub`, MUST responder `409` (`type_slug = google-account-conflict`).
- Si no existe ninguna cuenta, SHALL crear un usuario con `password_hash = NULL`, `google_sub` y rol `CLIENT`.

En caso exitoso, MUST responder `200` emitiendo `access_token` en JSON y la cookie `HttpOnly` de `refresh_token` idéntica a `POST /api/v1/auth/login`. Para cuentas solo-Google (`password_hash IS NULL`), el login local con contraseña MUST responder `401` indistinguible (timing-safe), y el cambio de contraseña o email que exige contraseña actual MUST responder `400` (`type_slug = oauth-no-password`).

En el frontend, `LoginPage` y `RegisterPage` SHALL mostrar el botón `"Continuar con Google"` (Google Identity Services) únicamente cuando `VITE_GOOGLE_CLIENT_ID` esté configurado, degradando limpiamente (oculto) en caso contrario.

#### Scenario: Google login no configurado
- **GIVEN** `GOOGLE_CLIENT_ID` vacío en backend
- **WHEN** se invoca `POST /api/v1/auth/google`
- **THEN** responde `503` con `type = urn:foodstore:error:google-auth-not-configured`

#### Scenario: Token de Google inválido o sin email verificado
- **WHEN** se envía un ID Token inválido o con `email_verified = false`
- **THEN** responde `401` con `type = urn:foodstore:error:invalid-google-token` y no emite sesión

#### Scenario: Nuevo usuario creado con Google
- **GIVEN** un ID Token válido cuyo `sub` y `email` no existen en la base
- **WHEN** se invoca `POST /api/v1/auth/google`
- **THEN** se crea el usuario con rol `CLIENT`, `password_hash = NULL` y `google_sub`, y responde `200` con `access_token` y cookie `HttpOnly` de `refresh_token`

#### Scenario: Vinculación automática con cuenta local existente
- **GIVEN** una cuenta local activa con `email = ada@example.com` y `google_sub = NULL`
- **WHEN** se envía un ID Token válido de Google con `email = ada@example.com` y `email_verified = true`
- **THEN** se guarda `google_sub` en esa cuenta sin perder su contraseña local y responde `200` con `access_token` y cookie `HttpOnly`

#### Scenario: Cuenta solo-Google sin contraseña local
- **GIVEN** una cuenta creada con Google (`password_hash = NULL`)
- **WHEN** intenta autenticarse en `/auth/login` o cambiar contraseña/email en `/users/me`
- **THEN** `/auth/login` responde `401` indistinguible y `/users/me` responde `400` con `type = urn:foodstore:error:oauth-no-password`
