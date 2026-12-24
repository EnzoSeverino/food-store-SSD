# rbac Specification

## Purpose

Define quǸ rutas exigen autenticaci��n y c��mo se autoriza el acceso segǧn los roles vigentes del usuario, para que cualquier m��dulo posterior proteja sus endpoints con el mismo mecanismo y las mismas respuestas.

## Requirements

### Requirement: Rutas pǧblicas sin autenticaci��n

Registro y login SHALL aceptar peticiones sin header `Authorization`. El endpoint de refresh MUST aceptar el refresh token del cuerpo sin exigir access token.

#### Scenario: Registro an��nimo
- **WHEN** un visitante sin token invoca el registro
- **THEN** la petici��n se procesa y no responde `401` por falta de credenciales

#### Scenario: Login an��nimo
- **WHEN** un visitante sin token invoca el login
- **THEN** la petici��n se procesa y no responde `401` por falta de credenciales

#### Scenario: Refresh an��nimo
- **WHEN** un cliente sin access token env��a un refresh token vigente
- **THEN** la petici��n se procesa y no responde `401` por falta de access token

### Requirement: Autenticaci��n obligatoria en rutas protegidas

Toda ruta protegida SHALL exigir un access token vǭlido en `Authorization: Bearer <token>` y MUST responder `401` con `WWW-Authenticate: Bearer` cuando falte, sea invǭlido o estǸ expirado.

#### Scenario: Sin cabecera de autorizaci��n
- **WHEN** se solicita una ruta protegida sin header `Authorization`
- **THEN** recibe `401` con cabecera `WWW-Authenticate` de tipo Bearer

#### Scenario: Token invǭlido
- **WHEN** se solicita una ruta protegida con un token con firma invǭlida o formato incorrecto
- **THEN** recibe `401` y no se ejecuta el endpoint

#### Scenario: Token expirado
- **WHEN** se solicita una ruta protegida con un token cuya expiraci��n pas��
- **THEN** recibe `401` con un mensaje que indica que el token expir��

#### Scenario: Usuario inexistente
- **WHEN** se presenta un token vǭlido cuyo usuario ya no existe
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
- **WHEN** solicita una ruta que declara ǧnicamente el rol `ADMIN`
- **THEN** recibe `403` con el envelope de error

#### Scenario: Rol suficiente
- **GIVEN** un usuario autenticado con rol `ADMIN`
- **WHEN** solicita una ruta que declara el rol `ADMIN`
- **THEN** la petici��n se ejecuta y responde con Ǹxito

#### Scenario: Usuario con mǧltiples roles
- **GIVEN** un usuario autenticado con roles `CLIENT` y `PEDIDOS`
- **WHEN** solicita una ruta que declara el rol `PEDIDOS`
- **THEN** la petici��n se ejecuta y responde con Ǹxito

### Requirement: Roles evaluados contra el estado vigente

La autorizaci��n SHALL resolverse con los roles actuales del usuario en la base de datos y MUST NOT confiar ǧnicamente en los roles incluidos en el token.

#### Scenario: Rol revocado despuǸs de emitir el token
- **GIVEN** un access token emitido cuando el usuario ten��a rol `ADMIN`
- **WHEN** el rol `ADMIN` se revoca en la base y el usuario solicita una ruta solo para `ADMIN`
- **THEN** recibe `403` aunque el token todav��a mencione `ADMIN`

#### Scenario: Rol otorgado despuǸs de emitir el token
- **GIVEN** un access token emitido cuando el usuario no ten��a rol `ADMIN`
- **WHEN** el rol `ADMIN` se otorga en la base y el usuario solicita una ruta solo para `ADMIN`
- **THEN** la petici��n se ejecuta sin exigir un login nuevo
