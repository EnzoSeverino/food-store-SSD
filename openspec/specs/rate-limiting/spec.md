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

### Requirement: Respuesta al exceder la cuota

Una respuesta `429` SHALL usar el envelope de error estǭndar e incluir la cabecera `Retry-After` con los segundos de espera recomendados para esa ventana. El `type` MUST identificar el error de l��mite de tasa.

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
