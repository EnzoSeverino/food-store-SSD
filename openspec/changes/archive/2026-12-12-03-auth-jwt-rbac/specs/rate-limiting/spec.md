# Spec Delta

## Purpose

Define los límites de peticiones por dirección IP sobre los endpoints de autenticación, la ventana de cada límite y la respuesta observable cuando la cuota se agota.

## ADDED Requirements

### Requirement: Límite de intentos de login

El endpoint de login SHALL aceptar como máximo 5 peticiones por dirección IP en una ventana de 15 minutos. La sexta petición dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Dentro del límite
- **WHEN** una IP realiza 5 peticiones de login dentro de 15 minutos
- **THEN** cada petición se procesa normalmente según las credenciales enviadas

#### Scenario: Sexta petición
- **WHEN** la misma IP realiza una sexta petición de login dentro de la ventana
- **THEN** recibe `429` y la petición no evalúa credenciales

### Requirement: Límite de registros

El endpoint de registro SHALL aceptar como máximo 3 peticiones por dirección IP en una ventana de 1 hora. La cuarta petición dentro de la ventana MUST rechazarse con `429`.

#### Scenario: Dentro del límite
- **WHEN** una IP realiza 3 registros dentro de 1 hora
- **THEN** cada registro se procesa normalmente

#### Scenario: Cuarta petición
- **WHEN** la misma IP realiza un cuarto registro dentro de la ventana
- **THEN** recibe `429` y no se crea ningún usuario

### Requirement: Respuesta al exceder la cuota

Una respuesta `429` SHALL usar el envelope de error estándar e incluir la cabecera `Retry-After` con los segundos de espera recomendados para esa ventana. El `type` MUST identificar el error de límite de tasa.

#### Scenario: Cabecera de reintento
- **WHEN** se supera cualquier límite de autenticación
- **THEN** la respuesta incluye `Retry-After` con un valor entero de segundos mayor que cero

#### Scenario: Envelope de error
- **WHEN** se supera cualquier límite de autenticación
- **THEN** el cuerpo contiene `type`, `title`, `status`, `detail` e `instance`, con `status` igual a `429`

### Requirement: Cuota aislada por dirección IP

La cuota SHALL contabilizarse por dirección IP. El consumo de una IP MUST NOT reducir la cuota disponible de otra.

#### Scenario: IPs independientes
- **GIVEN** una IP que ya agotó su cuota de login
- **WHEN** otra IP realiza una petición de login dentro de la misma ventana
- **THEN** la segunda IP se evalúa normalmente y no recibe `429` por la cuota de la primera

### Requirement: Recuperación tras la ventana

La cuota SHALL liberarse cuando transcurre la ventana configurada. Una petición posterior al vencimiento MUST evaluarse normalmente.

#### Scenario: Reintento después de la ventana
- **GIVEN** una IP que agotó su cuota de login
- **WHEN** realiza una nueva petición una vez transcurridos los 15 minutos
- **THEN** la petición se evalúa normalmente y no recibe `429` por la cuota anterior
