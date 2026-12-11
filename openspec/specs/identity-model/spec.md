# identity-model Specification

## Purpose

Define el esquema persistente de identidad y catálogos base: tablas, claves semánticas, restricciones de integridad, normalización y campos de auditoría que el resto del sistema referencia.

## Requirements

### Requirement: Tablas de identidad con auditoría

El esquema SHALL contener las tablas `usuarios`, `roles`, `usuarios_roles` y `refresh_tokens`. Cada una MUST tener `created_at` con valor por defecto al insertar y `updated_at` que avanza en cada modificación.

#### Scenario: Alta de un usuario
- **WHEN** se inserta un usuario sin especificar marcas de tiempo
- **THEN** `created_at` y `updated_at` quedan establecidos automáticamente

#### Scenario: Modificación de un usuario
- **WHEN** se modifica un usuario existente
- **THEN** `updated_at` avanza y `created_at` no cambia

### Requirement: Email único y normalizado

El email de un usuario SHALL almacenarse en minúsculas y MUST tener una restricción de unicidad con índice de búsqueda.

#### Scenario: Alta con email repetido
- **WHEN** se intenta registrar un email ya existente, sin importar la combinación de mayúsculas
- **THEN** la operación falla por violación de unicidad y no se crea un segundo usuario

#### Scenario: Alta con mayúsculas
- **WHEN** se registra `Juan@Example.com`
- **THEN** el valor persistido es `juan@example.com`

### Requirement: Credenciales nunca en texto plano

La contraseña SHALL persistirse únicamente como hash bcrypt con costo de trabajo mínimo 12. El esquema MUST NOT contener ninguna columna que almacene la contraseña original.

#### Scenario: Alta de usuario con contraseña
- **WHEN** se crea un usuario con una contraseña
- **THEN** el valor almacenado es un hash verificable contra ella y distinto del original

#### Scenario: Dos usuarios con la misma contraseña
- **WHEN** dos usuarios se crean con la misma contraseña
- **THEN** sus hashes almacenados son distintos

### Requirement: Roles como clave semántica

La tabla `roles` SHALL usar `codigo` como clave primaria, con los valores `ADMIN`, `STOCK`, `PEDIDOS` y `CLIENT`. La tabla `usuarios_roles` MUST tener clave primaria compuesta `(usuario_id, rol_codigo)`.

#### Scenario: Rol identificado por código
- **WHEN** el código solicita el rol con código `ADMIN`
- **THEN** obtiene ese rol sin depender de un identificador numérico ni del orden de inserción

#### Scenario: Rol duplicado para un usuario
- **WHEN** se intenta asignar a un usuario un rol que ya tiene
- **THEN** la operación falla por violación de la clave primaria compuesta y conserva una sola asignación

#### Scenario: Rol inexistente
- **WHEN** se intenta asignar a un usuario un `rol_codigo` que no existe en `roles`
- **THEN** la operación falla por violación de clave foránea

### Requirement: Integridad referencial de identidad

Las asignaciones de rol y los refresh tokens SHALL referenciar un usuario existente mediante clave foránea y MUST eliminarse cuando el usuario se elimina físicamente. La asignación de rol MUST registrar quién la otorgó de forma opcional.

#### Scenario: Eliminación física de un usuario
- **WHEN** se elimina físicamente un usuario con roles y refresh tokens
- **THEN** sus asignaciones de rol y sus refresh tokens se eliminan con él

#### Scenario: Asignación otorgada por otro usuario
- **WHEN** un administrador asigna un rol a un usuario
- **THEN** la asignación registra el identificador del administrador en `asignado_por_id`

### Requirement: Refresh tokens almacenados como hash

La tabla `refresh_tokens` SHALL almacenar únicamente el SHA-256 del token en `token_hash`, con restricción de unicidad, junto a `expires_at` y `revoked_at`. El token original MUST NOT persistirse.

#### Scenario: Emisión de un refresh token
- **WHEN** se emite un refresh token
- **THEN** la fila contiene un `token_hash` de 64 caracteres y una `expires_at` futura

#### Scenario: Revocación
- **WHEN** se revoca un refresh token
- **THEN** `revoked_at` queda establecido y la fila se conserva como registro de auditoría

#### Scenario: Búsqueda por token presentado
- **WHEN** un cliente presenta un refresh token
- **THEN** la búsqueda se hace por el SHA-256 del token presentado y no por el token en claro

### Requirement: Catálogos con clave semántica

Las tablas `estados_pedido` y `formas_pago` SHALL usar `codigo` como clave primaria. `estados_pedido` MUST incluir `orden` y `es_terminal`; `formas_pago` MUST incluir `habilitado`.

#### Scenario: Estado identificado por código
- **WHEN** se consulta el estado con código `PENDIENTE`
- **THEN** se obtiene su descripción, su orden y su valor de `es_terminal`

#### Scenario: Estado terminal
- **WHEN** se consultan los estados con `es_terminal` verdadero
- **THEN** el resultado contiene únicamente `ENTREGADO` y `CANCELADO`

#### Scenario: Forma de pago deshabilitada
- **WHEN** una forma de pago tiene `habilitado` falso
- **THEN** la fila se conserva y deja de ofrecerse para nuevos pedidos

### Requirement: Usuarios con borrado lógico

La tabla `usuarios` SHALL tener `deleted_at` nulo por defecto. Un usuario con `deleted_at` establecido MUST dejar de ser visible para las lecturas de identidad sin que se borre su fila.

#### Scenario: Baja lógica de un usuario
- **WHEN** se elimina lógicamente un usuario
- **THEN** su fila permanece con `deleted_at` establecido y deja de aparecer en los listados
