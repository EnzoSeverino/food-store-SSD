# rbac Specification

## Purpose

Define qué rutas exigen autenticación y cómo se autoriza el acceso según los roles vigentes del usuario, para que cualquier módulo posterior proteja sus endpoints con el mismo mecanismo y las mismas respuestas.

## Requirements

### Requirement: Rutas públicas sin autenticación

Registro y login SHALL aceptar peticiones sin header `Authorization`. El endpoint de refresh MUST aceptar el refresh token del cuerpo sin exigir access token.

#### Scenario: Registro anónimo
- **WHEN** un visitante sin token invoca el registro
- **THEN** la petición se procesa y no responde `401` por falta de credenciales

#### Scenario: Login anónimo
- **WHEN** un visitante sin token invoca el login
- **THEN** la petición se procesa y no responde `401` por falta de credenciales

#### Scenario: Refresh anónimo
- **WHEN** un cliente sin access token envía un refresh token vigente
- **THEN** la petición se procesa y no responde `401` por falta de access token

### Requirement: Autenticación obligatoria en rutas protegidas

Toda ruta protegida SHALL exigir un access token válido en `Authorization: Bearer <token>` y MUST responder `401` con `WWW-Authenticate: Bearer` cuando falte, sea inválido o esté expirado.

#### Scenario: Sin cabecera de autorización
- **WHEN** se solicita una ruta protegida sin header `Authorization`
- **THEN** recibe `401` con cabecera `WWW-Authenticate` de tipo Bearer

#### Scenario: Token inválido
- **WHEN** se solicita una ruta protegida con un token con firma inválida o formato incorrecto
- **THEN** recibe `401` y no se ejecuta el endpoint

#### Scenario: Token expirado
- **WHEN** se solicita una ruta protegida con un token cuya expiración pasó
- **THEN** recibe `401` con un mensaje que indica que el token expiró

#### Scenario: Usuario inexistente
- **WHEN** se presenta un token válido cuyo usuario ya no existe
- **THEN** recibe `401` y no se ejecuta el endpoint

#### Scenario: Cuenta desactivada
- **GIVEN** un access token válido emitido antes de desactivar la cuenta
- **WHEN** el usuario tiene `activo = false` y solicita una ruta protegida
- **THEN** recibe `401` con `detail` `"Cuenta desactivada"` y cabecera `WWW-Authenticate: Bearer`

#### Scenario: Cuenta desactivada en rutas con autenticación opcional
- **GIVEN** un access token válido emitido antes de desactivar la cuenta
- **WHEN** el usuario tiene `activo = false` y solicita una ruta con autenticación opcional
- **THEN** se trata como petición anónima (no se resuelven roles ni privilegios de gestión)

### Requirement: Acceso denegado por rol insuficiente

Cuando una ruta declara roles permitidos y el usuario autenticado no posee ninguno, el sistema SHALL responder `403`. El acceso MUST concederse cuando el usuario posee al menos uno de los roles declarados.

#### Scenario: Rol insuficiente
- **GIVEN** un usuario autenticado con rol `CLIENT`
- **WHEN** solicita una ruta que declara únicamente el rol `ADMIN`
- **THEN** recibe `403` con el envelope de error

#### Scenario: Rol suficiente
- **GIVEN** un usuario autenticado con rol `ADMIN`
- **WHEN** solicita una ruta que declara el rol `ADMIN`
- **THEN** la petición se ejecuta y responde con éxito

#### Scenario: Usuario con múltiples roles
- **GIVEN** un usuario autenticado con roles `CLIENT` y `PEDIDOS`
- **WHEN** solicita una ruta que declara el rol `PEDIDOS`
- **THEN** la petición se ejecuta y responde con éxito

### Requirement: Roles evaluados contra el estado vigente

La autorización SHALL resolverse con los roles actuales del usuario en la base de datos y MUST NOT confiar únicamente en los roles incluidos en el token.

#### Scenario: Rol revocado después de emitir el token
- **GIVEN** un access token emitido cuando el usuario tenía rol `ADMIN`
- **WHEN** el rol `ADMIN` se revoca en la base y el usuario solicita una ruta solo para `ADMIN`
- **THEN** recibe `403` aunque el token todavía mencione `ADMIN`

#### Scenario: Rol otorgado después de emitir el token
- **GIVEN** un access token emitido cuando el usuario no tenía rol `ADMIN`
- **WHEN** el rol `ADMIN` se otorga en la base y el usuario solicita una ruta solo para `ADMIN`
- **THEN** la petición se ejecuta sin exigir un login nuevo
