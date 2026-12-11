# Proposal

## Why

El repositorio no tiene código: `backend/` y `frontend/` contienen solo `.gitkeep` y `.env.example`. Ninguna de las 77 historias de usuario puede implementarse sin un runtime backend con configuración por entorno, acceso a datos transaccional y patrones transversales (repositorio, Unit of Work, dependencias de autorización, manejo de errores).

Sin este change, cada uno de los 17 changes siguientes reimplementaría su propia conexión, su propio formato de error y su propio manejo de transacciones, y el contrato HTTP que consume el frontend quedaría definido por accidente en el primer endpoint que se escriba.

## What Changes

- **Estructura feature-first del backend**: `backend/app/` con `core/`, `shared/`, `db/` y `modules/` (un paquete por módulo del ERD). El esqueleto de carpetas de los 10 módulos queda fijado; cada change posterior llena el suyo.
- **Aplicación FastAPI**: `main.py` con CORS desde `CORS_ORIGINS`, registro de routers bajo el prefijo `/api/v1`, Swagger en `/docs` y ReDoc en `/redoc`.
- **Configuración por entorno** (`core/config.py`) con `pydantic-settings`: `DATABASE_URL`, `SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `CORS_ORIGINS`, más las credenciales del administrador semilla.
- **Base de datos** (`core/database.py`): engine asíncrono y session factory de SQLAlchemy sobre PostgreSQL con `pool_pre_ping`; la sesión la abre el `UnitOfWork` por operación, no el request.
- **Alembic** inicializado con autogenerate desde los modelos SQLModel y una migración reversible que crea las tablas de identidad y catálogos: `usuarios`, `roles`, `usuarios_roles`, `refresh_tokens`, `estados_pedido`, `formas_pago`.
- **Seed idempotente** (`python -m app.db.seed`): 4 roles por código (`ADMIN`, `STOCK`, `PEDIDOS`, `CLIENT`), 6 estados de pedido por código con `orden` y `es_terminal`, 3 formas de pago (`MERCADOPAGO`, `EFECTIVO`, `TRANSFERENCIA`) y 1 usuario administrador cuyas credenciales salen de variables de entorno.
- **`BaseRepository[T]`** genérico (`get_by_id`, `list_all`, `count`, `create`, `update`, `soft_delete`, `hard_delete`) con exclusión por defecto de registros con `deleted_at` no nulo y paginación `skip`/`limit` que devuelve total.
- **`UnitOfWork`** como context manager asíncrono: abre sesión al entrar, expone repositorios, hace `commit()` al salir sin excepción y `rollback()` si hay excepción.
- **Dependencias de FastAPI**: `get_current_user` (extrae y valida el bearer JWT, 401 si falla) y `require_role(roles)` (403 si el usuario no tiene ninguno de los roles).
- **Errores RFC 7807** en un handler global: `type`, `title`, `status`, `detail`, `instance`, más el extension member `errors: [{field, message}]` para errores de validación. Los 500 no filtran stack traces al cliente pero sí se loguean completos en el servidor.
- **Validación y sanitización de entrada**: esquemas Pydantic estrictos por defecto, rechazo de campos desconocidos, eliminación de etiquetas HTML y caracteres de control en texto libre y consultas siempre parametrizadas vía ORM.
- **Primitivas de rate limiting**: `slowapi` inicializado con un handler que devuelve 429 en RFC 7807 y `Retry-After`. Los límites concretos se aplican en los endpoints de `auth-jwt-rbac`.
- **Suite de tests** de la fundación: arranque de la app, envelope de error, atomicidad del UoW (rollback ante excepción), filtrado de soft delete, idempotencia del seed y reversibilidad de la migración.

## Capabilities

### New Capabilities
- `http-api`: contrato de la superficie HTTP — prefijo versionado `/api/v1`, CORS por entorno, envelope de error RFC 7807 con errores por campo, manejo de 429 y validación/sanitización de entrada.
- `persistence`: garantías de acceso a datos — atomicidad del Unit of Work, contrato del repositorio base, soft delete invisible por defecto y paginación con total.
- `identity-model`: esquema persistente de identidad y catálogos — tablas, claves foráneas, unicidad de email y de `(usuario_id, rol_codigo)`, claves primarias semánticas en los catálogos, tipos fijos y campos de auditoría.
- `bootstrap-data`: datos de arranque — códigos estables de roles y estados, idempotencia del seed y creación del administrador desde entorno.

### Modified Capabilities
Ninguna: `openspec/specs/` está vacío, este es el primer change del proyecto.

## Impact

- **Código**: crea `backend/` completo (aplicación, `core/`, `shared/`, esqueleto de `modules/`, `alembic/`, tests). No toca `frontend/` — eso es `02-setup-frontend-foundation`.
- **Contrato consumido por el frontend**: el prefijo `/api/v1` y el envelope RFC 7807 quedan fijados acá y condicionan los tipos de `shared/api` en el change `02`.
- **Base de datos**: seis tablas nuevas y una migración reversible. `alembic downgrade -1` debe volver a base vacía sin errores.
- **Dependencias backend**: `fastapi`, `uvicorn[standard]`, `sqlmodel`, `alembic`, `psycopg[binary]`, `pydantic-settings`, `pydantic[email-validator]`, `bcrypt`, `python-jose[cryptography]`, `slowapi`, `pytest`, `pytest-asyncio`, `httpx`. `bcrypt` reemplaza a `passlib[bcrypt]` (ver design D8).
- **Configuración**: `.env.example` suma `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOMBRE` y `TEST_DATABASE_URL`; conserva los nombres ya versionados (`ACCESS_TOKEN_EXPIRE_MINUTES`, `MP_*`).
- **Precedencia documental**: `docs/Integrador.txt` (ERD v5) manda sobre la forma del esquema — claves primarias semánticas (`roles.codigo`, `estados_pedido.codigo`, `formas_pago.codigo`), claves foráneas por código (`rol_codigo`, `estado_codigo`, `forma_pago_codigo`) y columnas de auditoría `created_at`/`updated_at`/`deleted_at`. `docs/Historias_de_usuario.txt` manda sobre el comportamiento (flujos, validaciones, reglas). Quedan superados por esta decisión: los IDs numéricos de rol y estado de `US-000b`/`RN-RB01`, las formas de pago "Tarjeta de crédito/débito" de `US-000b` (duplican a `MERCADOPAGO`) y los nombres `creado_en`/`actualizado_en`/`eliminado_en`.
- **Desvío deliberado de `US-000b`**: esa historia pide crear *todas* las tablas del ERD v5 en una sola migración. Este change crea solo identidad y catálogos; el resto de las tablas las crea el change dueño de cada dominio con su propia migración. Motivo: 10 tablas vacías sin modelo de dominio generan código muerto y hacen irrevisable el diseño de cada dominio. La reversibilidad se mantiene por change.

## Fuera de alcance

- Endpoints de registro, login, refresh y logout (`auth-jwt-rbac`).
- Middleware de refresh y guards de rol del frontend (`app-shell-role-navigation`).
- Tablas de catálogo de productos y de pedidos (`categories-hierarchy` en adelante).
- Cualquier UI.
