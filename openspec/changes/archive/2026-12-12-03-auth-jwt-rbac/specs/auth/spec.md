# Spec Delta

## Purpose

Define el ciclo de vida completo de la sesión de un usuario —registro, login, emisión, rotación y revocación de tokens, rehidratación y cierre de sesión— junto con los formularios de acceso que lo consumen en el SPA.

## ADDED Requirements

### Requirement: Registro de cliente con rol automático

El sistema SHALL crear una cuenta a partir de `nombre`, `apellido`, `email` y `password`, normalizar el email a minúsculas, persistir la contraseña solo como hash bcrypt y asignar el rol `CLIENT` desde el servidor. La respuesta SHALL ser `201` con un par de tokens válido.

#### Scenario: Registro exitoso
- **WHEN** un visitante envía nombre, apellido, email no registrado y contraseña de al menos 8 caracteres
- **THEN** recibe `201` con `access_token` y `refresh_token`, y el usuario persistido tiene exactamente el rol `CLIENT`

#### Scenario: Email ya registrado
- **WHEN** se intenta registrar un email que ya existe, sin importar mayúsculas
- **THEN** recibe `409` con el envelope de error y no se crea un segundo usuario

#### Scenario: Contraseña demasiado corta
- **WHEN** se envía una contraseña de menos de 8 caracteres
- **THEN** recibe `400` con una entrada en `errors` que identifica el campo `password`

#### Scenario: Intento de elegir el rol
- **WHEN** el cuerpo del registro incluye un campo de rol, por ejemplo `rol`
- **THEN** recibe `400` por campo desconocido y el usuario creado conserva solo el rol `CLIENT`

#### Scenario: Contraseña nunca en claro
- **WHEN** se registra un usuario
- **THEN** el valor almacenado en la base es un hash verificable contra la contraseña y distinto de ella

### Requirement: Login con respuesta indistinguible

El sistema SHALL autenticar con `email` y `password` y responder `200` con un access token y un refresh token. Un email inexistente y una contraseña incorrecta MUST producir la misma respuesta `401`, sin revelar cuál falló.

#### Scenario: Credenciales válidas
- **WHEN** un usuario registrado envía su email y contraseña correctos
- **THEN** recibe `200` con `access_token`, `refresh_token`, `token_type` y `expires_in`

#### Scenario: Email inexistente
- **WHEN** se intenta login con un email que no está registrado
- **THEN** recibe `401` con el mismo `detail` que una contraseña incorrecta

#### Scenario: Contraseña incorrecta
- **WHEN** se intenta login con un email registrado y una contraseña equivocada
- **THEN** recibe `401` con el mismo `detail` que un email inexistente

#### Scenario: Email en mayúsculas
- **WHEN** se intenta login con el email del usuario escrito en mayúsculas
- **THEN** la autenticación se resuelve contra el email normalizado y el login procede

### Requirement: Contenido del access token

El access token SHALL firmarse con HS256 y MUST incluir el identificador del usuario, su email, sus roles y una expiración de 30 minutos desde la emisión. El refresh token MUST ser un valor opaco de 7 días de vigencia, sin datos del usuario embebidos.

#### Scenario: Claims del token
- **WHEN** se emite un access token para un usuario con rol `CLIENT`
- **THEN** el token decodificado contiene `sub` con el id del usuario, `email`, `roles` con `CLIENT` y `exp` a 30 minutos

#### Scenario: Vigencia del refresh token
- **WHEN** se emite un refresh token
- **THEN** su expiración registrada es de 7 días y el valor presentado al cliente no contiene claims legibles

### Requirement: Rotación de refresh tokens

Un refresh token válido SHALL canjearse por un par nuevo en `POST /auth/refresh`, revocando el token presentado y emitiendo un reemplazo con nueva expiración de 7 días. Un token expirado o desconocido MUST responder `401` sin emitir tokens.

#### Scenario: Rotación exitosa
- **WHEN** se presenta un refresh token vigente y no revocado
- **THEN** recibe `200` con un access token nuevo y un refresh token nuevo, y el token presentado queda revocado

#### Scenario: Token expirado
- **WHEN** se presenta un refresh token cuya expiración ya pasó
- **THEN** recibe `401` y no se emite ningún token

#### Scenario: Token desconocido
- **WHEN** se presenta un valor que no corresponde a ningún refresh token emitido
- **THEN** recibe `401` y no se modifica ningún token del usuario

### Requirement: Detección de reuso de refresh token

Presentar un refresh token ya revocado SHALL tratarse como replay: el sistema MUST revocar todos los refresh tokens vigentes del usuario y responder `401`.

#### Scenario: Reuso tras rotación
- **GIVEN** un refresh token que ya fue rotado
- **WHEN** se vuelve a presentar el token rotado
- **THEN** recibe `401` y todos los refresh tokens del usuario quedan revocados, incluido el último emitido

#### Scenario: Sesión inválida tras el replay
- **GIVEN** un reuso de refresh token detectado
- **WHEN** el cliente intenta refrescar con el token más reciente
- **THEN** recibe `401` y debe volver a autenticarse

### Requirement: Logout con revocación

`POST /auth/logout` SHALL revocar el refresh token indicado para un usuario autenticado y responder `204`. El access token MUST seguir siendo aceptado hasta su expiración natural.

#### Scenario: Logout exitoso
- **WHEN** un usuario autenticado envía su refresh token vigente a logout
- **THEN** recibe `204` y ese refresh token queda revocado

#### Scenario: Refresh revocado no canjeable
- **GIVEN** un refresh token revocado por logout
- **WHEN** se presenta en el endpoint de refresh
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

La página de login SHALL validar email y contraseña antes de enviar, SHALL guardar tokens y usuario en el estado de sesión al autenticar y MUST mostrar un mensaje que no distinga si falló el email o la contraseña.

#### Scenario: Login exitoso en la interfaz
- **WHEN** el usuario envía credenciales válidas desde el formulario
- **THEN** la sesión queda guardada con tokens y usuario, y la aplicación navega fuera del login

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

La página de registro SHALL recopilar nombre, apellido, email y contraseña, SHALL mostrar los errores por campo que devuelve la API y MUST iniciar la sesión al completar el registro.

#### Scenario: Registro exitoso en la interfaz
- **WHEN** el usuario completa datos válidos desde el formulario
- **THEN** la cuenta se crea, la sesión queda guardada y la aplicación navega fuera del registro

#### Scenario: Email duplicado en la interfaz
- **WHEN** el backend responde `409` porque el email ya existe
- **THEN** el formulario muestra el mensaje de email ya registrado y conserva los datos ingresados

#### Scenario: Error de validación por campo
- **WHEN** el backend responde `400` con `errors` por campo
- **THEN** cada mensaje se muestra junto al campo correspondiente

#### Scenario: Contraseña corta en la interfaz
- **WHEN** el usuario ingresa una contraseña de menos de 8 caracteres
- **THEN** el formulario muestra el requisito de longitud y no envía la petición
