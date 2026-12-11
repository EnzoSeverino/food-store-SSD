# Tasks

## 1. Esqueleto y dependencias

- [x] 1.1 Crear el árbol de `backend/` de D1 (`app/core`, `app/db`, `app/shared/repositories`, `app/modules/*`, `alembic/`) con `__init__.py` en cada paquete Python; verificar con `Get-ChildItem backend -Recurse -Directory` que existen los 10 módulos y que `python -c "import app"` no falla.
- [x] 1.2 Crear `backend/requirements.txt` con las dependencias del proposal y sus versiones mayores fijadas (`bcrypt>=5.1,<6`, `python-jose[cryptography]>=3.5,<4`, sin `passlib`); verificar que `pip install -r requirements.txt` termina sin error, que `pip check` no reporta conflictos y que `python -c "import fastapi, sqlmodel, alembic, psycopg, slowapi, jose, bcrypt, nh3, pydantic_settings"` importa todo; confirmar que la versión de `slowapi` instalada importa y registra su middleware con la versión de Starlette que trajo FastAPI (probarlo con una ruta `@limiter.limit` mínima descartable).
- [x] 1.3 Actualizar `backend/.env.example` con `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOMBRE` y `TEST_DATABASE_URL`, corregir el valor de ejemplo de `SECRET_KEY` a 64 caracteres y documentar el formato aceptado de `CORS_ORIGINS`, y agregar al `README.md` raíz el setup del backend (`venv`, install, migrar, seed, uvicorn); verificar que cada comando documentado corre tal cual está escrito y que copiar `.env.example` a `.env` produce una app que arranca.

## 2. Configuración y aplicación

- [x] 2.1 Implementar `app/core/config.py` con `pydantic-settings`: lectura de `.env`, `CORS_ORIGINS` como lista con un validador que acepta coma-separado y JSON, normalización de `DATABASE_URL` a `postgresql+psycopg://` y validación de longitud mínima de `SECRET_KEY` (64 caracteres); verificar con `pytest tests/core/test_config.py` que una URL sin driver se normaliza, que `CORS_ORIGINS=http://localhost:5173` produce una lista de un elemento (y que el valor JSON también), y que una `SECRET_KEY` corta falla al instanciar.
- [x] 2.2 Implementar `app/core/database.py` con `create_async_engine` y `async_sessionmaker(expire_on_commit=False)`; verificar con un test de integración que `SELECT 1` contra `TEST_DATABASE_URL` responde usando un engine propio del fixture con `poolclass=NullPool`, sin reutilizar el engine del módulo (debe pasar corriendo la suite con dos tests async en loops distintos).
- [x] 2.3 Implementar `app/main.py` como factory: CORS desde `CORS_ORIGINS` con `allow_credentials=False`, routers bajo `/api/v1`, `/docs`, `/redoc` y `/openapi.json`; verificar con `httpx.ASGITransport` que `/docs` y `/openapi.json` responden 200, que un preflight desde un origen permitido devuelve su `Access-Control-Allow-Origin` y que un origen ajeno no lo recibe.

## 3. Errores y validación de entrada

- [x] 3.1 Implementar `app/shared/errors.py` con `AppError` y sus subclases (`NotFoundError`, `ConflictError`, `UnauthorizedError`, `ForbiddenError`, `InputValidationError`, `RateLimitError`), cada una con `status`, `title` y `type` URN; verificar con tests unitarios que cada subclase produce el status y el `type` esperados y que `InputValidationError` no se confunde con `pydantic.ValidationError` en los imports de `handlers.py`.
- [x] 3.2 Implementar `app/shared/handlers.py` y registrarlos en `main.py`: `AppError`, `RequestValidationError` → 400 con `errors[{field,message}]` y `field` en ruta con puntos (`body.items.0.nombre`, `query.page`), `RateLimitExceeded` → 429 con `Retry-After`, `StarletteHTTPException` → mismo envelope, `Exception` → 500 genérico logueado; declarar el 400 en `responses` para que `/openapi.json` no anuncie 422; verificar con tests que los cinco caminos devuelven `application/problem+json`, que el 500 no contiene el mensaje de la excepción original (usando `ASGITransport(..., raise_app_exceptions=False)`) y que el 429 sale del handler de `slowapi` con la versión de Starlette instalada.
- [x] 3.3 Implementar `app/shared/schemas.py` (`BaseSchema` con `extra="forbid"` y `str_strip_whitespace`, más una variante sin strip para credenciales), los alias `StrictInt`/`StrictFloat`, el validador de contraseña por bytes UTF-8 (≤72) y `app/shared/sanitize.py` con `nh3` y filtrado de caracteres de control; verificar con tests que un campo desconocido da 400, que `"37"` en un campo entero da 400, que `<b>hola</b>` se persiste como `hola`, que un texto con `\x00` pierde el carácter de control, que `"  clave  "` conserva sus espacios en el campo password y que una cadena con comillas SQL se almacena literal.

## 4. Modelos y migración de identidad

- [x] 4.1 Implementar los modelos SQLModel con nombres, tipos y constraints de D2 y del ERD v5: `Usuario`, `Rol`, `UsuarioRol` en `app/modules/usuarios/model.py`, `RefreshToken` en `app/modules/refreshtokens/model.py`, `EstadoPedido` en `app/modules/pedidos/model.py` y `FormaPago` en `app/modules/pagos/model.py`; incluir `created_at`/`updated_at` en las cuatro tablas de identidad y `CHECK (email = lower(email))`, y usar `ON DELETE CASCADE` en `usuario_id` y `ON DELETE SET NULL` en `usuarios_roles.asignado_por_id`; verificar con un test que `app.db.base.metadata.tables` contiene exactamente las seis tablas, que las PK son `id`, `codigo` o compuesta según corresponde y que las acciones de FK son las declaradas.
- [x] 4.2 Configurar Alembic (`alembic.ini`, `alembic/env.py`, `app/db/base.py` con imports de todos los modelos y `MetaData(naming_convention=...)`); verificar que `alembic revision --autogenerate` genera una migración que crea las seis tablas, que incluye el `CHECK` de email y las acciones `ON DELETE`, y que el archivo no incluye `DROP` ni tablas ajenas.
- [x] 4.3 Ajustar la migración para que `downgrade()` elimine las tablas en orden inverso a las FKs y para que los timestamps se declaren `TIMESTAMPTZ` (no hay arrays ni decimales en estas seis tablas); verificar `alembic upgrade head` → `alembic downgrade -1` → `alembic upgrade head` sobre base vacía sin errores.
- [x] 4.4 Escribir tests de integración de las constraints: email duplicado con distinta capitalización falla, email con mayúsculas viola el `CHECK` si se inserta por SQL crudo, `(usuario_id, rol_codigo)` duplicado falla, FK a `rol_codigo` inexistente falla, borrado físico de usuario elimina sus roles y refresh tokens, borrar al administrador que asignó roles deja `asignado_por_id` en nulo y `updated_at` avanza al modificar; verificar con `pytest tests/modules/test_identity_model.py`.

## 5. Persistencia: repositorio y Unit of Work

- [x] 5.1 Implementar `app/shared/repositories/base.py` con `BaseRepository[T]` (`get_by_id`, `list_all`, `count`, `paginate`, `create`, `update`, `soft_delete`, `hard_delete`) y detección de `deleted_at`; consultar con `await session.execute(select(...))`/`.scalars()` y no con el `session.exec()` síncrono de SQLModel; verificar con tests que un registro con `deleted_at` no aparece en `get_by_id` ni en `list_all`, que `incluir_eliminados=True` lo devuelve y que `paginate` informa el total filtrado.
- [x] 5.2 Implementar `app/core/uow.py` como context manager async que crea la sesión, expone repositorios y hace `commit`/`rollback` en `__aexit__`; agregar el fixture de tests que trunca las seis tablas con `RESTART IDENTITY CASCADE` antes de cada test; verificar con tests que una salida sin excepción persiste, que una excepción revierte todo y que dos tests consecutivos no ven datos del anterior.
- [x] 5.3 Implementar `app/shared/pagination.py` con `Page[T]`; verificar con un test que la serialización expone `items`, `total`, `skip` y `limit`.
- [x] 5.4 Verificar la atomicidad end-to-end: una función que crea un usuario y luego lanza excepción no deja usuario ni asignación de rol; y que ninguna llamada a `commit()` existe fuera de `app/core/uow.py` (`Select-String -Path app\**\*.py -Pattern '\.commit\('` solo debe encontrar el UoW).

## 6. Seguridad

- [x] 6.1 Implementar `hash_password`/`verify_password` con `bcrypt` y `gensalt(rounds=12)` en `app/core/security.py`; verificar con tests que el hash tiene 60 caracteres, que verifica contra el original, que no verifica contra otra contraseña, que dos hashes de la misma contraseña difieren, que 72 bytes funcionan, que 73 bytes son rechazados por el validador del schema (400, no 500) y que `verify_password` devuelve `False` con un hash corrupto en lugar de lanzar.
- [x] 6.2 Implementar `create_access_token`/`decode_token` con `python-jose` HS256 y claims `sub`, `email`, `roles`, `exp`, llamando siempre `jwt.decode(..., algorithms=["HS256"])`; verificar con tests que un token válido se decodifica, que uno firmado con otra clave falla, que uno expirado falla y que un token con `alg: none` o `alg: RS256` es rechazado.
- [x] 6.3 Implementar `app/shared/dependencies.py` con `get_current_user` (`HTTPBearer(auto_error=False)`, 401 con `WWW-Authenticate: Bearer` sin header, token inválido o usuario inexistente) y `require_role(roles)` contra los roles de la base (403 con rol insuficiente, 200 con rol permitido); verificar con tests sobre una ruta de prueba montada solo en el test que falta el header da 401 (no 403) y que revocar el rol en la base corta el acceso sin esperar al token.

## 7. Seed de datos

- [x] 7.1 Implementar `app/db/seed.py` para roles, estados y formas de pago con `INSERT ... ON CONFLICT (codigo) DO NOTHING`; verificar que tras dos ejecuciones consecutivas los conteos son 4, 6 y 3 y que los códigos son los del ERD.
- [x] 7.2 Implementar el alta del administrador desde `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NOMBRE` con rol `ADMIN`; verificar que sin una variable la ejecución falla nombrando la faltante, que con el email ya existente no cambia la contraseña y que el usuario creado verifica su contraseña contra el hash.
- [x] 7.3 Documentar en el `README.md` el comando `python -m app.db.seed`, su idempotencia y las variables `ADMIN_*`; verificar que el comando documentado corre sobre una base migrada y que una segunda corrida no altera conteos.

## 8. Verificación integral

- [x] 8.1 Ejecutar `pytest` completo sobre `TEST_DATABASE_URL` y verificar que los tests de las cuatro capabilities pasan sin warnings de deprecación de SQLModel/SQLAlchemy ni errores de loop cerrado, y que `pip check` queda limpio.
- [x] 8.2 Levantar `uvicorn app.main:app --reload` sobre una base migrada y sembrada; verificar manualmente `/docs`, `/openapi.json` (el 400 de validación declarado y sin 422), que `GET /api/v1/inexistente` y `GET /inexistente` devuelven RFC 7807 con `status: 404`, y que el arranque no ejecuta el seed (conteos intactos antes y después).
- [x] 8.3 Revisar el diff completo contra `design.md` y confirmar que los módulos de `app/modules/` no contienen archivos `router.py`/`service.py` vacíos ni lógica de negocio de changes futuros.

## Workflow follow-up

- Archivar el change cuando la revisión esté aprobada: `openspec archive 01-setup-backend-foundation`.
- Verificar que `openspec/specs/` contiene las cuatro capabilities y que `docs/CHANGES.md` sigue siendo el orden de trabajo.
