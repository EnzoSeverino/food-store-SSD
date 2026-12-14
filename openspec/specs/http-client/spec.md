# http-client Specification

## Purpose

Define cómo el cliente HTTP conserva la sesión del usuario ante la expiración del access token, cómo rehidrata la sesión al arrancar y cómo traduce los fallos de la API en mensajes comprensibles.

## Requirements

### Requirement: Renovación automática ante una respuesta 401

Cuando una petición autenticada recibe `401`, el cliente SHALL intentar renovar la sesión con el refresh token vigente. Si la renovación responde con tokens nuevos, SHALL reemplazar el access token y el refresh token almacenados y SHALL reintentar la petición original exactamente una vez, conservando método, cuerpo y cabeceras.

#### Scenario: Access token expirado

- **GIVEN** una sesión activa con un refresh token vigente y un access token expirado
- **WHEN** una petición autenticada recibe `401`
- **THEN** el cliente renueva la sesión, reintenta la petición con el access token nuevo y entrega la respuesta exitosa sin exponer el `401`

#### Scenario: Tokens rotados

- **WHEN** la renovación devuelve un par de tokens nuevo
- **THEN** el estado de sesión conserva el access token y el refresh token devueltos, no los anteriores

#### Scenario: Un solo reintento

- **GIVEN** una petición que ya fue reintentada tras una renovación exitosa
- **WHEN** el reintento vuelve a recibir `401`
- **THEN** la petición se rechaza sin una segunda renovación ni un tercer intento

### Requirement: Una sola renovación para peticiones concurrentes

Si varias peticiones reciben `401` mientras hay una renovación en curso, el cliente SHALL iniciar una única renovación y SHALL resolver todas las peticiones pendientes con el resultado de esa renovación. Ninguna petición concurrente MUST emitir una renovación adicional.

#### Scenario: Ráfaga de peticiones

- **GIVEN** tres peticiones autenticadas en vuelo y un access token expirado
- **WHEN** las tres reciben `401`
- **THEN** se emite exactamente una petición de renovación

#### Scenario: Resolución tras la renovación

- **GIVEN** una renovación exitosa compartida por tres peticiones
- **WHEN** la renovación termina
- **THEN** las tres peticiones se reintentan una vez con el token nuevo y ninguna queda bloqueada

#### Scenario: Renovación fallida compartida

- **GIVEN** una renovación fallida compartida por varias peticiones
- **WHEN** la renovación termina
- **THEN** todas las peticiones se rechazan y la sesión se cierra una sola vez

### Requirement: Fin de sesión cuando la renovación falla

Si la renovación responde `401`, no hay refresh token o el refresh token ya no es canjeable, el cliente SHALL limpiar la sesión local y SHALL redirigir al usuario a `/login` una sola vez, sin reintentar la petición original ni iniciar nuevas renovaciones.

#### Scenario: Refresh expirado

- **GIVEN** una sesión cuyo access token y refresh token expiraron
- **WHEN** una petición recibe `401` y la renovación falla
- **THEN** la sesión local queda vacía y la aplicación redirige a `/login`

#### Scenario: Sin refresh token

- **GIVEN** un access token presente sin refresh token
- **WHEN** una petición recibe `401`
- **THEN** no se emite una renovación, la sesión local queda vacía y la aplicación redirige a `/login`

#### Scenario: Redirección única

- **GIVEN** varias peticiones que fallan por la misma renovación fallida
- **WHEN** la sesión se cierra
- **THEN** la redirección a `/login` ocurre una sola vez

### Requirement: Exclusiones del flujo de renovación

Las peticiones de login y registro SHALL quedar fuera del flujo de renovación: un `401` en ellas MUST NOT renovar la sesión, MUST NOT limpiar una sesión existente y MUST NOT redirigir. El logout SHALL quedar fuera del flujo y su resultado MUST NOT impedir que la sesión local se limpie.

#### Scenario: Credenciales inválidas

- **GIVEN** un visitante sin sesión
- **WHEN** el login responde `401`
- **THEN** no se emite una renovación, no se redirige y el formulario muestra el error de credenciales

#### Scenario: Registro rechazado

- **WHEN** el registro responde `401`
- **THEN** no se emite una renovación y no se altera ninguna sesión

#### Scenario: Logout con access token expirado

- **GIVEN** una sesión activa cuyo access token ya expiró
- **WHEN** el usuario cierra sesión y el endpoint responde `401`
- **THEN** no se emite una renovación y la sesión local se limpia igualmente

#### Scenario: Replay del refresh

- **WHEN** la propia petición de renovación responde `401`
- **THEN** no se inicia otra renovación y la sesión se cierra con una única redirección

### Requirement: La renovación no revive una sesión cerrada

Una renovación en curso MUST NOT restaurar tokens si la sesión cambió mientras estaba pendiente. Si el usuario cerró sesión o inició sesión con otra cuenta antes de que la renovación respondiera, el resultado MUST descartarse.

#### Scenario: Logout durante la renovación

- **GIVEN** una renovación en curso
- **WHEN** el usuario cierra sesión antes de que la renovación responda con tokens nuevos
- **THEN** la sesión permanece vacía y los tokens de la renovación no se almacenan

#### Scenario: Cambio de cuenta durante la renovación

- **GIVEN** una renovación en curso para el usuario A
- **WHEN** el usuario B inicia sesión antes de que la renovación responda
- **THEN** la sesión de B conserva sus propios tokens y el resultado de A se descarta

### Requirement: Rehidratación de la sesión al arrancar

Al iniciar la aplicación con una sesión persistida, el cliente SHALL consultar `GET /auth/me` y SHALL actualizar el usuario y sus roles con la respuesta. Mientras la consulta está pendiente SHALL usar el usuario persistido. Un `401` SHALL seguir el flujo de renovación y, si falla, cerrar la sesión; un fallo de red MUST NOT cerrar la sesión.

#### Scenario: Roles actualizados

- **GIVEN** una sesión persistida con roles desactualizados
- **WHEN** `/auth/me` responde con roles distintos
- **THEN** el usuario y sus roles se actualizan sin recargar el documento

#### Scenario: Sesión persistida visible durante la consulta

- **GIVEN** una sesión persistida
- **WHEN** la aplicación arranca y `/auth/me` aún no respondió
- **THEN** la navegación usa el usuario y los roles persistidos

#### Scenario: `/auth/me` no autorizado

- **GIVEN** una sesión persistida cuyo refresh token ya no es válido
- **WHEN** `/auth/me` responde `401`
- **THEN** la sesión local se limpia y la aplicación redirige a `/login`

#### Scenario: Fallo de red en la rehidratación

- **GIVEN** una sesión persistida y la API inalcanzable
- **WHEN** `/auth/me` falla por red
- **THEN** la sesión persistida se conserva y la navegación mantiene el usuario conocido

#### Scenario: Sin sesión persistida

- **WHEN** la aplicación arranca sin sesión
- **THEN** no se consulta `/auth/me` ni se emite ninguna petición de renovación

### Requirement: Mapeo de errores HTTP a mensajes

El cliente SHALL traducir los errores de la API a mensajes comprensibles: `403` → "No tenés permisos para esta acción", `404` → "Recurso no encontrado", `429` → "Demasiadas solicitudes, esperá un momento", `5xx` → "Error interno, intentá de nuevo más tarde" y fallo de red → "No pudimos conectar con el servidor. Revisá tu conexión". Los errores `400` con detalle por campo SHALL conservar cada mensaje asociado a su campo y MUST NOT reemplazarse por un mensaje genérico.

#### Scenario: Prohibido

- **WHEN** una petición responde `403`
- **THEN** el mensaje disponible es "No tenés permisos para esta acción"

#### Scenario: No encontrado

- **WHEN** una petición responde `404`
- **THEN** el mensaje disponible es "Recurso no encontrado"

#### Scenario: Límite de solicitudes

- **WHEN** una petición responde `429`
- **THEN** el mensaje disponible es "Demasiadas solicitudes, esperá un momento"

#### Scenario: Error del servidor

- **WHEN** una petición responde `500` o superior
- **THEN** el mensaje disponible es "Error interno, intentá de nuevo más tarde"

#### Scenario: Fallo de red

- **WHEN** una petición no obtiene respuesta
- **THEN** el mensaje disponible es "No pudimos conectar con el servidor. Revisá tu conexión"

#### Scenario: Validación por campo

- **WHEN** una petición responde `400` con errores por campo
- **THEN** cada error conserva su campo y su mensaje original

### Requirement: Avisos no bloqueantes de errores

Los errores `403`, `404`, `429`, `5xx` y de red SHALL anunciarse mediante un aviso no bloqueante que no mueve el foco. El aviso SHALL ser el mismo mensaje del mapeo y MUST NOT duplicarse mientras uno idéntico siga visible. Los errores `400` y `401` MUST NOT generar avisos globales: los primeros pertenecen al formulario y los segundos al flujo de sesión.

#### Scenario: Aviso de error global

- **WHEN** una petición responde `500`
- **THEN** aparece un aviso con "Error interno, intentá de nuevo más tarde" y el foco no cambia

#### Scenario: Sin duplicados

- **GIVEN** un aviso de error todavía visible
- **WHEN** otra petición produce el mismo mensaje
- **THEN** no se agrega un segundo aviso idéntico

#### Scenario: Error de validación sin aviso global

- **WHEN** una petición responde `400` con errores por campo
- **THEN** no aparece un aviso global y los errores se muestran junto a sus campos

#### Scenario: Credenciales inválidas sin aviso global

- **WHEN** el login responde `401`
- **THEN** no aparece un aviso global y el formulario muestra el error
