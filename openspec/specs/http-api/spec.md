# http-api Specification

## Purpose

Define el contrato HTTP observable de la API: versionado de rutas, orígenes permitidos, formato uniforme de errores, respuesta ante límites de tasa y validación de entrada, para que el frontend y todos los módulos dependan del mismo comportamiento.

## Requirements

### Requirement: Rutas de negocio versionadas

Todos los endpoints de negocio SHALL exponerse bajo el prefijo `/api/v1`. La documentación interactiva y el esquema OpenAPI MUST permanecer accesibles en rutas sin versión.

#### Scenario: Endpoint de negocio bajo el prefijo versionado
- **WHEN** un cliente solicita un recurso de negocio en `/api/v1/<recurso>`
- **THEN** la petición se enruta al endpoint correspondiente

#### Scenario: Ruta sin versión no resuelve
- **WHEN** un cliente solicita el mismo recurso sin el prefijo `/api/v1`
- **THEN** la API responde 404 con el envelope de error estándar

#### Scenario: Documentación accesible
- **WHEN** un cliente solicita `/docs`, `/redoc` u `/openapi.json` con documentación habilitada (`ENABLE_DOCS=true` o `ENVIRONMENT != "production"`)
- **THEN** recibe la documentación o el esquema sin exigir autenticación

#### Scenario: Documentación deshabilitada en producción
- **WHEN** `ENVIRONMENT=production` sin `ENABLE_DOCS=true` y un cliente solicita `/docs`, `/redoc` u `/openapi.json`
- **THEN** recibe `404`

### Requirement: CORS restringido a orígenes configurados

La API SHALL permitir peticiones cross-origin únicamente desde los orígenes declarados en la configuración de entorno y con métodos (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`) y cabeceras (`Authorization`, `Content-Type`, `Accept`, `Idempotency-Key`, `X-Requested-With`) explícitamente autorizados (sin wildcards `*`). MUST rechazar el resto.

#### Scenario: Origen permitido
- **WHEN** un navegador envía un preflight desde un origen incluido en `CORS_ORIGINS`
- **THEN** la respuesta incluye ese origen en `Access-Control-Allow-Origin`

#### Scenario: Origen no permitido
- **WHEN** un navegador envía un preflight desde un origen ausente de `CORS_ORIGINS`
- **THEN** la respuesta no incluye cabeceras que autoricen ese origen

### Requirement: Errores en formato RFC 7807

Toda respuesta 4xx o 5xx generada por la aplicación SHALL usar `Content-Type: application/problem+json` y MUST incluir los miembros `type`, `title`, `status` y `detail`. Las respuestas que produce el middleware de CORS antes de llegar a la aplicación quedan fuera de esta garantía.

#### Scenario: Recurso inexistente
- **WHEN** un cliente solicita un recurso que no existe
- **THEN** recibe 404 con `type`, `title`, `status` y `detail` describiendo el problema

#### Scenario: Recurso de otro usuario
- **WHEN** un cliente autenticado solicita un recurso que pertenece a otro usuario
- **THEN** recibe 404 con el mismo envelope, sin revelar que el recurso existe

### Requirement: Errores de validación con detalle por campo

Cuando el cuerpo de una petición no cumple su esquema, la API SHALL responder 400 con el miembro de extensión `errors`, un arreglo de objetos `{field, message}` que identifique cada campo inválido.

#### Scenario: Campo obligatorio ausente
- **WHEN** el cliente envía un cuerpo sin un campo obligatorio
- **THEN** recibe 400 y `errors` contiene una entrada con el nombre del campo y el motivo

#### Scenario: Tipo de dato incorrecto
- **WHEN** el cliente envía un valor no numérico en un campo numérico
- **THEN** recibe 400 con esa violación listada en `errors`

#### Scenario: Campo desconocido
- **WHEN** el cliente envía un campo que el esquema no declara
- **THEN** recibe 400 y el campo desconocido se informa en `errors`

### Requirement: Los fallos internos no filtran detalles

Una respuesta 500 SHALL NOT exponer stack traces, nombres de tablas, rutas internas ni mensajes de excepción. El servidor MUST registrar el stack trace completo con nivel de error.

#### Scenario: Excepción no controlada
- **WHEN** una petición provoca una excepción no controlada
- **THEN** el cliente recibe 500 con un `detail` genérico y el log del servidor contiene el stack trace

### Requirement: Límite de tasa excedido

Cuando una ruta declara un límite de peticiones y la cuota se agota, la API SHALL responder 429 con el envelope de error estándar y la cabecera `Retry-After` indicando los segundos para reintentar.

#### Scenario: Cuota agotada
- **WHEN** un cliente supera el número de peticiones permitidas en la ventana configurada
- **THEN** recibe 429 con `Retry-After` y un `detail` que indica el límite alcanzado

### Requirement: Cabeceras de seguridad HTTP

Toda respuesta HTTP de la aplicación SHALL incluir `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: strict-origin-when-cross-origin`. Las rutas de API (excluyendo documentación interactiva) MUST incluir `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. En `ENVIRONMENT=production` las respuestas MUST incluir `Strict-Transport-Security`.

### Requirement: Entrada validada y saneada

Todo string de texto libre recibido SHALL normalizarse y MUST almacenarse sin etiquetas HTML ni caracteres de control, preservando `&` literal sin HTML-entitizarlo a `&amp;` ni reconstruir entidades de etiquetas (`&lt;`, `&gt;`). Las URLs de imagen (`imagen_url`) MUST usar estrictamente esquema `http` o `https` con host válido y sin caracteres de control ni HTML escaping. Todas las consultas MUST usar parámetros vinculados, nunca concatenación de valores.

#### Scenario: Texto con marcado HTML
- **WHEN** el cliente envía un nombre que contiene etiquetas HTML
- **THEN** el valor persistido contiene el texto sin etiquetas ejecutables

#### Scenario: Valor con sintaxis SQL
- **WHEN** el cliente envía un valor que contiene comillas o sintaxis SQL
- **THEN** el valor se almacena literalmente y no altera la consulta ejecutada

### Requirement: Endpoints de salud y disponibilidad

La API SHALL exponer endpoints sin autenticación ni prefijo `/api/v1` para monitoreo de liveness y readiness:
- `GET /health` (liveness): MUST responder `200 OK` con `{"status": "ok"}` mientras el proceso responda.
- `GET /health/ready` (readiness): MUST verificar conectividad real a PostgreSQL (`SELECT 1`). Si la base está disponible responde `200 OK` con `{"status": "ok", "database": "ok"}`; si no está disponible responde `503 Service Unavailable` con envelope RFC 7807.

#### Scenario: Servicio vivo
- **WHEN** se consulta `GET /health`
- **THEN** responde `200 OK` con `{"status": "ok"}`

#### Scenario: Base de datos disponible
- **WHEN** se consulta `GET /health/ready` y PostgreSQL responde a `SELECT 1`
- **THEN** responde `200 OK` con `{"status": "ok", "database": "ok"}`

#### Scenario: Base de datos no disponible
- **WHEN** se consulta `GET /health/ready` y falla la verificación de conectividad a PostgreSQL
- **THEN** responde `503 Service Unavailable` con `application/problem+json` y sin filtrar detalles internos
