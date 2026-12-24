# http-client Specification

## Purpose

Define cómo el cliente HTTP conserva la sesión del usuario ante la expiración del access token usando cookies `HttpOnly`, cómo rehidrata la sesión al arrancar (incluyendo React `<StrictMode>`) y cómo traduce los fallos de la API en mensajes comprensibles.

## Requirements

### Requirement: Envío de credenciales y header Authorization

El cliente HTTP SHALL crearse con `withCredentials: true` para enviar la cookie `HttpOnly` de sesión en las peticiones al backend. Cuando existe un `accessToken` en memoria, SHALL establecer `Authorization: Bearer <token>`; cuando no existe, MUST eliminar cualquier cabecera `Authorization` previa de la petición antes de enviarla o reintentarla.

#### Scenario: Eliminación de Authorization tras logout
- **GIVEN** una petición que originalmente llevaba `Authorization: Bearer <token>`
- **WHEN** se vuelve a pasar por el interceptor sin `accessToken` en memoria
- **THEN** la cabecera `Authorization` es eliminada

### Requirement: Renovación automática ante una respuesta 401

Cuando una petición autenticada recibe `401`, el cliente SHALL verificar primero si la generación de sesión (`sessionGeneration`) coincide con la actual y si el `accessToken` ya rotó respecto al usado en la petición fallida. Si ya rotó en la misma sesión, SHALL reintentar directamente sin disparar una nueva llamada a `/auth/refresh`. En caso contrario, SHALL invocar `POST /auth/refresh` (credenciales por cookie `HttpOnly`), actualizar el `accessToken` en memoria y reintentar la petición original exactamente una vez.

#### Scenario: Access token expirado
- **GIVEN** una sesión activa con cookie `HttpOnly` vigente y un access token expirado
- **WHEN** una petición autenticada recibe `401`
- **THEN** el cliente renueva la sesión, reintenta la petición con el access token nuevo y entrega la respuesta exitosa sin exponer el `401`

#### Scenario: Token ya rotado por otra petición
- **GIVEN** dos peticiones enviadas con `access-1` donde la primera ya completó la renovación a `access-2`
- **WHEN** la segunda recibe `401` tardío con `access-1`
- **THEN** el cliente reintenta con `access-2` sin emitir una segunda llamada a `/auth/refresh`

#### Scenario: Un solo reintento y expiración en segundo 401
- **GIVEN** una petición que ya fue reintentada tras una renovación exitosa (`_retry === true`)
- **WHEN** el reintento vuelve a recibir `401`
- **THEN** la petición se rechaza sin un tercer intento y, si pertenece a la misma generación de sesión, se cierra la sesión una sola vez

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
- **THEN** todas las peticiones se rechazan y, si el error es `401`/`403`, la sesión se cierra una sola vez

### Requirement: Fin de sesión solo ante rechazo de autenticación en la renovación

Si `POST /auth/refresh` responde `401` o `403`, o no existe `accessToken` para iniciar la renovación, el cliente SHALL limpiar el estado de sesión (`clearSessionState`) y SHALL redirigir al usuario a `/login` una sola vez. Ante fallos transitorios de red (`status === 0`) o errores `5xx` en `/auth/refresh`, el cliente MUST NOT cerrar la sesión ni redirigir.

#### Scenario: Refresh expirado o revocado
- **GIVEN** una sesión cuyo access token y cookie de refresh expiraron
- **WHEN** una petición recibe `401` y `/auth/refresh` responde `401` o `403`
- **THEN** la sesión local y estado derivado quedan vacíos y la aplicación redirige a `/login` una sola vez

#### Scenario: Fallo transitorio de red o 5xx en refresh
- **GIVEN** una sesión activa
- **WHEN** una petición recibe `401` y `/auth/refresh` falla con `status === 0` o `503`
- **THEN** la petición original se rechaza, pero la sesión local NO se cierra ni se redirige a `/login`

#### Scenario: Redirección única
- **GIVEN** varias peticiones que fallan por la misma renovación rechazada con `401`/`403`
- **WHEN** la sesión se cierra
- **THEN** la redirección a `/login` ocurre una sola vez

### Requirement: Exclusiones del flujo de renovación

Las peticiones de login, registro, refresh y logout SHALL quedar fuera del flujo de renovación (`skipAuthRefresh: true`) y no deben emitir avisos globales de error (`skipErrorToast: true`). El logout SHALL limpiar el estado local de sesión independientemente del resultado HTTP.

#### Scenario: Credenciales inválidas o cuenta desactivada
- **GIVEN** un visitante sin sesión
- **WHEN** el login responde `401` o `403`
- **THEN** no se emite una renovación, no se redirige, no se muestra un toast global y el formulario muestra el error correspondiente

#### Scenario: Logout con access token expirado
- **GIVEN** una sesión activa cuyo access token ya expiró
- **WHEN** el usuario cierra sesión y el endpoint responde `401`
- **THEN** no se emite una renovación y la sesión local se limpia igualmente

### Requirement: Sin replay cross-user ni resurrección tras cambio de sesión

Una renovación en curso MUST NOT restaurar tokens ni reintentar peticiones si `sessionGeneration` cambió (logout o cambio de cuenta) mientras estaba pendiente. En ese caso, la coordinación SHALL retornar `false` para descartar la respuesta y rechazar el reintento de la petición original.

#### Scenario: Logout durante la renovación
- **GIVEN** una renovación en curso
- **WHEN** el usuario cierra sesión antes de que la renovación responda con tokens nuevos
- **THEN** la sesión permanece vacía, los tokens se descartan y la petición original se rechaza sin reintentarse

#### Scenario: Cambio de cuenta durante la renovación
- **GIVEN** una renovación en curso para el usuario A
- **WHEN** el usuario B inicia sesión antes de que la renovación responda
- **THEN** la sesión de B conserva su propio token, el resultado de A se descarta y la petición del usuario A se rechaza sin reenviarse con el token de B

### Requirement: Rehidratación de la sesión al arrancar

Al iniciar la aplicación sin `accessToken` en memoria, `SessionBootstrap` SHALL ejecutar una única hidratación deduplicada (`POST /auth/refresh` seguido de `GET /auth/me`), segura bajo React `<StrictMode>`. Mientras está en curso, `isHydrating` es verdadero y `RequireAuth` muestra estado de carga en lugar de redirigir prematuramente a `/login`. Si ya existe un `accessToken` en memoria, SHALL consultar `GET /auth/me` para refrescar nombre y roles. Un logout o login concurrente MUST impedir que la hidratación sobrescriba el nuevo estado.

#### Scenario: Rehidratación silenciosa por cookie al recargar
- **GIVEN** una cookie `HttpOnly` vigente y memoria vacía tras recargar la página
- **WHEN** arranca la aplicación (incluso bajo `<StrictMode>`)
- **THEN** se emite una sola petición a `/auth/refresh` y una sola a `/auth/me`, el usuario y `accessToken` quedan hidratados en memoria y `isHydrating` vuelve a `false`

#### Scenario: Sin cookie válida al arrancar
- **GIVEN** un visitante anónimo sin cookie de refresh válida
- **WHEN** arranca la aplicación
- **THEN** `/auth/refresh` falla silenciosamente (sin toast global ni redirección forzada), `isHydrating` pasa a `false` y el usuario permanece anónimo

#### Scenario: Logout concurrente durante la hidratación
- **GIVEN** una llamada a `/auth/refresh` o `/auth/me` iniciada por `SessionBootstrap`
- **WHEN** el usuario cierra sesión o cambia de cuenta antes de que resuelva
- **THEN** el resultado de la hidratación se descarta y no resucita datos del usuario anterior

### Requirement: Mapeo de errores HTTP a mensajes y cancelaciones

El cliente SHALL traducir los errores de la API a mensajes comprensibles: `403` → "No tenés permisos para esta acción", `404` → "Recurso no encontrado", `429` → "Demasiadas solicitudes, esperá un momento", `502`/`503` → "El servicio no está disponible temporalmente. Intentá de nuevo en unos momentos", otros `5xx` → "Error interno, intentá de nuevo más tarde" y fallo de red → "No pudimos conectar con el servidor. Revisá tu conexión". Los errores `400` con detalle por campo SHALL conservar cada mensaje asociado a su campo. Las peticiones canceladas (`ERR_CANCELED`) MUST ignorarse en el notificador global y no clasificarse como fallo de red.

#### Scenario: Servicio no disponible (502/503)
- **WHEN** una petición responde `502` o `503`
- **THEN** el mensaje es "El servicio no está disponible temporalmente. Intentá de nuevo en unos momentos"

#### Scenario: Petición cancelada
- **WHEN** una petición se cancela con `AbortController` (`ERR_CANCELED`)
- **THEN** no se notifica al handler global de toasts y no se trata como error de red

### Requirement: Avisos no bloqueantes de errores y opt-out

Los errores `403`, `404`, `429`, `5xx` y de red SHALL anunciarse mediante un aviso no bloqueante que no mueve el foco, salvo cuando la petición especifique `skipErrorToast: true`. El aviso MUST NOT duplicarse mientras uno idéntico siga visible. Los errores `400`, `401` y cancelaciones (`ERR_CANCELED`) MUST NOT generar avisos globales.

#### Scenario: Opt-out con skipErrorToast
- **WHEN** una petición con `skipErrorToast: true` responde `403` o `404`
- **THEN** el error se propaga al llamador sin disparar un toast global

#### Scenario: Aviso de error global sin duplicados
- **GIVEN** un aviso de error todavía visible
- **WHEN** otra petición produce el mismo mensaje
- **THEN** no se agrega un segundo aviso idéntico
