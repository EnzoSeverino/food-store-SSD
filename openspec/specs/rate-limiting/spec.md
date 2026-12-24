# rate-limiting Specification

## Purpose

Define los l��mites de peticiones por direcci��n IP sobre los endpoints de autenticaci��n, la ventana de cada l��mite y la respuesta observable cuando la cuota se agota.

## Requirements

### Requirement: L��mite de intentos de login

El endpoint de login SHALL aceptar como mǭximo 5 peticiones por direcci��n IP en una ventana de 15 minutos. La sexta petici��n dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Dentro del l��mite
- **WHEN** una IP realiza 5 peticiones de login dentro de 15 minutos
- **THEN** cada petici��n se procesa normalmente segǧn las credenciales enviadas

#### Scenario: Sexta petici��n
- **WHEN** la misma IP realiza una sexta petici��n de login dentro de la ventana
- **THEN** recibe `429` y la petici��n no evalǧa credenciales

### Requirement: L��mite de registros

El endpoint de registro SHALL aceptar como mǭximo 3 peticiones por direcci��n IP en una ventana de 1 hora. La cuarta petici��n dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Dentro del l��mite
- **WHEN** una IP realiza 3 registros dentro de 1 hora
- **THEN** cada registro se procesa normalmente

#### Scenario: Cuarta petici��n
- **WHEN** la misma IP realiza un cuarto registro dentro de la ventana
- **THEN** recibe `429` y no se crea ningǧn usuario

### Requirement: Límite de refresh de sesión

El endpoint `POST /api/v1/auth/refresh` SHALL aceptar como máximo 30 peticiones por dirección IP en una ventana de 1 minuto. La petición número 31 dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Exceso en refresh
- **WHEN** la misma IP realiza 31 peticiones a `POST /api/v1/auth/refresh` dentro de 1 minuto
- **THEN** la petición 31 recibe `429` con `Retry-After` y `type` `urn:foodstore:error:rate-limit`

### Requirement: Límite de cambio de contraseña

El endpoint `POST /api/v1/users/me/password` SHALL aceptar como máximo 5 peticiones por dirección IP en una ventana de 15 minutos. La sexta petición dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Exceso en cambio de contraseña
- **WHEN** la misma IP realiza 6 peticiones a `POST /api/v1/users/me/password` dentro de 15 minutos
- **THEN** la sexta petición recibe `429` con `Retry-After` y `type` `urn:foodstore:error:rate-limit`

### Requirement: Límite de creación de pagos

El endpoint `POST /api/v1/pagos/crear` SHALL aceptar como máximo 10 peticiones por dirección IP en una ventana de 1 minuto. La petición número 11 dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Exceso en creación de pagos
- **WHEN** la misma IP realiza 11 peticiones a `POST /api/v1/pagos/crear` dentro de 1 minuto
- **THEN** la petición 11 recibe `429` con `Retry-After` y `type` `urn:foodstore:error:rate-limit`

### Requirement: Respuesta al exceder la cuota

Una respuesta `429` SHALL usar el envelope de error estǭndar e incluir la cabecera `Retry-After` con los segundos de espera recomendados para esa ventana. El `type` MUST identificar el error de l��mite de tasa.

### Requirement: Límite global y backend configurable

La API SHALL aplicar un límite global por defecto (`RATE_LIMIT_DEFAULT`, valor por defecto `200/minute`) y permitir configurar el almacenamiento (`RATE_LIMIT_STORAGE_URI`, por defecto `memory://`, compatible con `redis://`). Detrás de proxies declarados en `TRUSTED_PROXIES`, la IP del cliente SHALL resolverse desde `X-Forwarded-For` de derecha a izquierda ignorando proxies confiables; cuando la IP de origen no pertenece a `TRUSTED_PROXIES`, `X-Forwarded-For` MUST ignorarse.

#### Scenario: Cabecera de reintento
- **WHEN** se supera cualquier l��mite de autenticaci��n
- **THEN** la respuesta incluye `Retry-After` con un valor entero de segundos mayor que cero

#### Scenario: Envelope de error
- **WHEN** se supera cualquier l��mite de autenticaci��n
- **THEN** el cuerpo contiene `type`, `title`, `status`, `detail` e `instance`, con `status` igual a `429`

### Requirement: Cuota aislada por direcci��n IP

La cuota SHALL contabilizarse por direcci��n IP. El consumo de una IP MUST NOT reducir la cuota disponible de otra.

#### Scenario: IPs independientes
- **GIVEN** una IP que ya agot�� su cuota de login
- **WHEN** otra IP realiza una petici��n de login dentro de la misma ventana
- **THEN** la segunda IP se evalǧa normalmente y no recibe `429` por la cuota de la primera

### Requirement: Recuperaci��n tras la ventana

La cuota SHALL liberarse cuando transcurre la ventana configurada. Una petici��n posterior al vencimiento MUST evaluarse normalmente.

#### Scenario: Reintento despuǸs de la ventana
- **GIVEN** una IP que agot�� su cuota de login
- **WHEN** realiza una nueva petici��n una vez transcurridos los 15 minutos
- **THEN** la petici��n se evalǧa normalmente y no recibe `429` por la cuota anterior
