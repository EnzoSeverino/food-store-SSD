# persistence Specification

## Purpose

Garantiza que cada operación de escritura sea atómica y que todas las lecturas respeten de forma uniforme el borrado lógico y la paginación, sin importar el módulo que las ejecute.

## Requirements

### Requirement: Escrituras atómicas por unidad de trabajo

Todas las escrituras de una misma petición SHALL ocurrir en una única transacción. La transacción MUST confirmarse solo cuando la petición finaliza sin excepción.

#### Scenario: Petición exitosa con varias escrituras
- **WHEN** una petición crea dos registros relacionados y finaliza correctamente
- **THEN** ambos registros quedan persistidos al recibir el cliente la respuesta

#### Scenario: Excepción después de una escritura
- **WHEN** una petición crea un registro y luego lanza una excepción
- **THEN** ninguno de los registros de esa petición queda persistido

#### Scenario: Error de restricción en la segunda escritura
- **WHEN** la segunda escritura viola una restricción de integridad
- **THEN** la primera escritura también se revierte y el cliente recibe el error correspondiente

### Requirement: Lectura consistente dentro de la unidad de trabajo

Un registro escrito dentro de una unidad de trabajo SHALL ser visible para las lecturas posteriores de esa misma unidad antes de la confirmación.

#### Scenario: Leer lo recién creado
- **WHEN** la misma petición crea un registro y luego lo consulta por su identificador
- **THEN** la consulta devuelve el registro recién creado, sin necesidad de confirmar la transacción

### Requirement: El borrado lógico es invisible por defecto

Las lecturas SHALL excluir los registros con `deleted_at` distinto de nulo. Solo una consulta que lo pida explícitamente MUST poder incluirlos.

#### Scenario: Listado omite registros eliminados
- **WHEN** se listan registros de una entidad que tiene elementos con `deleted_at` no nulo
- **THEN** los eliminados no aparecen en el resultado

#### Scenario: Búsqueda por identificador de un registro eliminado
- **WHEN** se consulta por identificador un registro con `deleted_at` no nulo
- **THEN** el resultado es ausencia de registro, equivalente a un identificador inexistente

#### Scenario: Borrado lógico preserva el registro
- **WHEN** se elimina lógicamente un registro
- **THEN** la fila sigue existiendo con `deleted_at` establecido y deja de ser visible en las lecturas

### Requirement: Paginación con total

Todo listado paginado SHALL devolver los elementos de la página, el desplazamiento aplicado, el límite aplicado y el total de registros que cumplen los filtros.

#### Scenario: Página intermedia
- **WHEN** se solicita la segunda página de un conjunto mayor que el límite
- **THEN** la respuesta contiene solo los elementos de esa página y el total completo del conjunto filtrado

#### Scenario: Filtros aplicados al total
- **WHEN** se solicita un listado con un filtro que reduce el conjunto
- **THEN** el total devuelto corresponde al conjunto filtrado, no al total de la entidad

### Requirement: Los repositorios no confirman transacciones

Ningún repositorio SHALL confirmar ni revertir la transacción. La confirmación MUST ser responsabilidad exclusiva del límite de la unidad de trabajo.

#### Scenario: Repositorio usado sin unidad de trabajo
- **WHEN** un repositorio ejecuta una escritura fuera de una unidad de trabajo
- **THEN** el cambio no queda confirmado

#### Scenario: Excepción posterior a una escritura de repositorio
- **WHEN** una escritura de repositorio se ejecuta y luego la unidad de trabajo falla
- **THEN** la escritura se revierte aunque el repositorio haya informado éxito

### Requirement: Migraciones de esquema reversibles

Cada migración que altere el esquema SHALL poder revertirse con `alembic downgrade -1`, dejando la base en el estado anterior sin errores ni pérdida de datos de otros dominios.

#### Scenario: Revertir la migración inicial
- **WHEN** se ejecuta `alembic downgrade -1` sobre una base con la migración de identidad aplicada
- **THEN** las tablas creadas por esa migración desaparecen y la base queda vacía

#### Scenario: Reaplicar tras revertir
- **WHEN** se ejecuta `alembic upgrade head` después de revertir la migración
- **THEN** el esquema se reconstruye sin errores

### Requirement: Unidad de trabajo en modo solo lectura

Las operaciones puras de lectura SHALL poder ejecutarse con `UnitOfWork(readonly=True)`. En modo solo lectura, salir del contexto MUST revertir la transacción implícita en lugar de emitir `COMMIT`, y una llamada explícita a `commit()` MUST fallar con error.

#### Scenario: Consulta con UnitOfWork de solo lectura
- **WHEN** un flujo de lectura usa `UnitOfWork(readonly=True)`
- **THEN** no se emite `COMMIT` al finalizar y cualquier escritura accidental no queda persistida

#### Scenario: Intento de commit en modo solo lectura
- **WHEN** se invoca `await uow.commit()` sobre un `UnitOfWork(readonly=True)`
- **THEN** se lanza `RuntimeError`

### Requirement: Paginación determinista

`BaseRepository.paginate()` SHALL aplicar siempre una cláusula `ORDER BY` (explícita o por clave primaria ascendente por defecto) antes de `OFFSET`/`LIMIT` para garantizar resultados estables entre páginas.

#### Scenario: Orden por defecto por clave primaria
- **WHEN** se llama `paginate()` sin `order_by` explícito
- **THEN** los elementos se devuelven ordenados de forma determinista por clave primaria ascendente

### Requirement: Sincronización modelo-esquema y reversibilidad completa

Los modelos SQLModel y las migraciones Alembic SHALL permanecer sincronizados (`alembic check` sin drift pendiente, incluyendo `compare_server_default=True`), y la cadena completa de migraciones MUST soportar `alembic downgrade base` seguido de `alembic upgrade head`.

#### Scenario: Verificación de drift
- **WHEN** se ejecuta `alembic check` tras `alembic upgrade head`
- **THEN** finaliza con código 0 sin operaciones de migración pendientes
