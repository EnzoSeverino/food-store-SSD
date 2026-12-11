# bootstrap-data Specification

## Purpose

Define los datos de referencia que el sistema necesita para operar desde el primer arranque, con claves semánticas estables, ejecución explícita e idempotencia verificable.

## Requirements

### Requirement: Seed idempotente

Ejecutar el seed cualquier cantidad de veces SHALL dejar exactamente un registro por clave de negocio, sin duplicados ni errores.

#### Scenario: Primera ejecución
- **WHEN** se ejecuta el seed sobre una base recién migrada y vacía
- **THEN** se crean todos los datos de referencia definidos

#### Scenario: Segunda ejecución
- **WHEN** se vuelve a ejecutar el seed sobre una base ya sembrada
- **THEN** el conteo de registros por clave no cambia y la ejecución termina sin error

### Requirement: Roles sembrados por código

El seed SHALL crear los roles `ADMIN`, `STOCK`, `PEDIDOS` y `CLIENT` con esos códigos exactos como clave.

#### Scenario: Roles disponibles
- **WHEN** se consultan los roles después del seed
- **THEN** existen exactamente los cuatro códigos definidos y cada uno se recupera por su código

### Requirement: Estados de pedido sembrados

El seed SHALL crear los estados `PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO` y `CANCELADO`, con `orden` 1 a 6 según la secuencia de la máquina de estados y `es_terminal` verdadero solo para `ENTREGADO` y `CANCELADO`.

#### Scenario: Estados y su orden
- **WHEN** se consultan los estados de pedido ordenados por `orden`
- **THEN** aparecen en la secuencia `PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`

#### Scenario: Estados terminales
- **WHEN** se consultan los estados marcados como terminales
- **THEN** el resultado contiene únicamente `ENTREGADO` y `CANCELADO`

### Requirement: Formas de pago sembradas

El seed SHALL crear las formas de pago `MERCADOPAGO`, `EFECTIVO` y `TRANSFERENCIA` con `habilitado` verdadero.

#### Scenario: Formas de pago habilitadas
- **WHEN** se consultan las formas de pago habilitadas después del seed
- **THEN** el resultado contiene exactamente las tres formas definidas

### Requirement: Administrador inicial desde entorno

El seed SHALL crear un usuario administrador con rol `ADMIN` usando nombre, email y contraseña tomados de variables de entorno. Si el email ya existe, MUST NOT modificar su contraseña ni sus roles.

#### Scenario: Primera creación del administrador
- **WHEN** se ejecuta el seed con las variables de administrador definidas y sin usuario previo
- **THEN** existe un usuario con ese email, con hash de contraseña y la asignación del rol `ADMIN`

#### Scenario: Administrador ya existente
- **WHEN** se ejecuta el seed y el email del administrador ya existe con otra contraseña
- **THEN** el seed no altera esa contraseña ni duplica el usuario

#### Scenario: Variables de administrador ausentes
- **WHEN** se ejecuta el seed sin las variables de administrador
- **THEN** la ejecución falla con un mensaje que indica qué variable falta y no crea un administrador con credenciales por defecto

### Requirement: El seed no corre automáticamente

El arranque de la aplicación SHALL NOT ejecutar el seed. Los datos de referencia MUST cargarse solo mediante un comando explícito.

#### Scenario: Arranque sobre base migrada sin seed
- **WHEN** la aplicación arranca sobre una base migrada donde el seed nunca se ejecutó
- **THEN** las tablas de catálogo permanecen vacías y la aplicación arranca igual
