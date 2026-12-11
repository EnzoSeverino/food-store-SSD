# Design

## Context

Ver `proposal.md` — Why. Restricciones que moldean el diseño:

- El repo solo tiene `backend/.env.example` y `frontend/.env.example`; no hay código previo ni decisiones tomadas que respetar.
- `docs/Integrador.txt` (ERD v5) define claves primarias semánticas y claves foráneas por código; `docs/Descripcion.txt` y las historias usan nombres en español y, en algunos puntos, IDs numéricos.
- La arquitectura de capas es fija: `Router → Service → UnitOfWork → Repository → Model`, con dependencias unidireccionales y sin `commit()` en servicios.
- Los `.env.example` ya versionados usan `ACCESS_TOKEN_EXPIRE_MINUTES` y `MP_*`, no los nombres que menciona `US-000a`.

Decisiones de precedencia ya aprobadas: el ERD v5 manda sobre la forma del esquema; las historias mandan sobre el comportamiento.

## Goals / Non-Goals

**Goals:**

- Dejar un runtime backend ejecutable con una sola configuración de entorno.
- Fijar el contrato HTTP (`/api/v1`, envelope RFC 7807) antes de que exista el primer endpoint de negocio.
- Fijar las garantías transaccionales que los changes de pedidos y pagos van a necesitar.
- Entregar identidad y catálogos persistidos y sembrados, con migración reversible.

**Non-Goals:**

- Autenticación funcional: `security.py` expone las primitivas, pero login/refresh/logout son de `auth-jwt-rbac`.
- Cualquier endpoint de negocio: este change no registra routers de dominio.
- Frontend.
- Infraestructura de despliegue, contenedores o CI.

## Decisions

### D1. Estructura de directorios

```
backend/
├── alembic.ini
├── requirements.txt
├── pytest.ini
├── alembic/
│   ├── env.py
│   └── versions/
└── app/
    ├── main.py                  # app factory + CORS + handlers + routers
    ├── core/
    │   ├── config.py            # pydantic-settings
    │   ├── database.py          # engine + session factory async
    │   ├── security.py          # bcrypt + JWT
    │   └── uow.py               # UnitOfWork
    ├── db/
    │   ├── base.py              # importa todos los modelos (metadata de Alembic)
    │   └── seed.py              # python -m app.db.seed
    ├── shared/
    │   ├── errors.py            # excepciones de dominio + Problem Details
    │   ├── handlers.py          # exception handlers globales
    │   ├── pagination.py        # Page[T]
    │   ├── sanitize.py
    │   ├── schemas.py           # BaseSchema
    │   ├── dependencies.py      # get_current_user, require_role
    │   └── repositories/base.py # BaseRepository[T]
    └── modules/
        ├── auth/                # vacío (se llena en auth-jwt-rbac)
        ├── usuarios/            # Usuario, Rol, UsuarioRol + repositorio
        ├── refreshtokens/       # RefreshToken + repositorio
        ├── pedidos/             # EstadoPedido (catálogo de la FSM)
        ├── pagos/               # FormaPago (catálogo)
        ├── categorias/          # vacío
        ├── productos/           # vacío
        ├── ingredientes/        # vacío
        ├── direcciones/         # vacío
        └── admin/               # vacío
```

Los paquetes vacíos existen con `__init__.py` para fijar el layout que pide `US-000` sin dejar archivos de router o service sin contenido. Cada change posterior llena el suyo.

**Alternativa descartada**: organizar por capa técnica (`models/`, `routers/`, `services/`). Rompe la convención feature-first que exige la rúbrica (`docs/Integrador.txt` §2).

### D2. Nombres: dominio en español, infraestructura en inglés

| Elemento | Convención | Ejemplo |
|----------|------------|---------|
| Tabla | snake_case plural español | `usuarios`, `estados_pedido` |
| Columna de dominio | snake_case español | `precio_base`, `stock_cantidad`, `es_terminal` |
| Columna de auditoría | inglés (ERD v5) | `created_at`, `updated_at`, `deleted_at` |
| PK de catálogo | código semántico | `roles.codigo` |
| FK | `<entidad>_id` o `<entidad>_codigo` | `usuario_id`, `rol_codigo` |
| Clase | PascalCase español | `Usuario`, `EstadoPedido` |
| Módulo | plural español | `modules/pedidos/` |

**Por qué no todo en inglés**: los documentos, las tablas del ERD y los nombres de reglas ya son en español; traducir el dominio crea un mapeo mental permanente entre `Pedido` y `Order` en cada code review. **Por qué las columnas de auditoría en inglés**: son las únicas que el ERD v5 nombra explícitamente (`deleted_at`, `created_at`) y las usan los helpers genéricos.

### D3. Driver y sesión asíncrona

`postgresql+psycopg://` con `psycopg[binary]` en modo async, `create_async_engine` y `async_sessionmaker(expire_on_commit=False)`. El engine se crea con `pool_pre_ping=True`.

- `expire_on_commit=False` para que el objeto creado siga legible después del `commit` y se pueda serializar en la respuesta sin un segundo `SELECT`.
- La configuración normaliza `DATABASE_URL`: si viene como `postgresql://` (lo que hay en `.env.example`) le inserta el driver `+psycopg`.

**Alternativas**: `asyncpg` (más rápido, pero driver distinto al síncrono que usan las migraciones — habría dos URLs y dos comportamientos); driver síncrono dentro de `def` endpoints (pierde concurrencia y obliga a threadpool).

### D4. Unit of Work como único límite transaccional

`UnitOfWork` es un context manager async que crea la sesión, expone repositorios como propiedades y hace `commit()` en `__aexit__` sin excepción o `rollback()` si hubo excepción.

- El router abre el UoW y se lo pasa al service. El service nunca ve la `Session` y nunca llama `commit()`.
- Los repositorios reciben la sesión del UoW por constructor y solo hacen `flush()`, nunca `commit()`.
- Si el commit falla, la excepción se propaga y el handler global la traduce; el UoW no la silencia.

**Alternativa descartada**: sesión por middleware inyectada con `Depends(get_session)` y commit automático al final del request. Es más corto, pero acopla el commit al ciclo HTTP y hace imposible testear un service con dos UoW o sin request.

### D5. Repositorio base con soft delete opt-in

`BaseRepository[T]` detecta si el modelo tiene la columna `deleted_at`. Si la tiene, filtra `deleted_at IS NULL` en `get_by_id`, `list_all` y `count`; si no, no agrega filtro. `incluir_eliminados=True` lo desactiva explícitamente.

- `create()` hace `session.add` + `flush` y devuelve el objeto con su PK generada.
- `update()` aplica solo los campos enviados y hace `flush`.
- `paginate(skip, limit, filters)` devuelve `Page[T]` con `items`, `total`, `skip` y `limit`; el total se calcula con los mismos filtros.
- Los repositorios reciben un `AsyncSession`, así que consultan con `await session.execute(select(...))` y `.scalars()`. El `session.exec()` de SQLModel pertenece a la API síncrona y no existe en async: no intentar usarlo.
- `hard_delete()` existe para la purga física de refresh tokens vencidos. La revocación normal es lógica (`revoked_at`) y conserva la fila, como exige `identity-model`; en este change ningún modelo la usa todavía.

**Por qué detectar la columna en vez de una bandera por repositorio**: la bandera se olvida. La detección hace que agregar `deleted_at` a una tabla active el filtro automáticamente en todos los métodos heredados.

### D6. Errores: un solo formato, RFC 7807

Todas las respuestas 4xx/5xx salen de un handler global que arma `application/problem+json`:

```json
{
  "type": "urn:foodstore:error:validation",
  "title": "Solicitud inválida",
  "status": 400,
  "detail": "El cuerpo no cumple el esquema.",
  "instance": "/api/v1/pedidos",
  "errors": [{ "field": "items", "message": "no puede estar vacío" }]
}
```

- Jerarquía propia en `shared/errors.py`: `AppError` con `status`, `title`, `type_slug` y `detail`, más `NotFoundError`, `ConflictError`, `ForbiddenError`, `UnauthorizedError`, `InputValidationError`, `RateLimitError`. El nombre es `InputValidationError` y no `ValidationError` para no colisionar con `pydantic.ValidationError`, que `handlers.py` también importa.
- `RequestValidationError` (Pydantic) se mapea a **400**, no al 422 por defecto de FastAPI, porque `US-074` exige 400 para valores no numéricos y el frontend necesita un único código para errores de entrada.
- El mapeo de `errors` es explícito: se toma `exc.errors()` y se arma `{field, message}` con `field` como ruta con puntos (`body.items.0.nombre`, `query.page`, `path.id`) y `message` desde `msg`. No se serializa el `input` ni el `ctx` de Pydantic: pueden contener valores no serializables a JSON.
- `errors` es un *extension member* permitido por RFC 7807; no reemplaza el envelope, lo completa.
- El 400 de validación se declara en OpenAPI (`responses={400: ...}`) para que el contrato generado no siga anunciando el 422 por defecto de FastAPI, que ya no se emite.
- El handler de `Exception` loguea `logger.exception(...)` y responde un `detail` genérico. Los 404 de ruta no encontrada pasan por el mismo formato.
- Requisito acotado: "toda respuesta 4xx/5xx en `problem+json`" aplica a las respuestas que produce la aplicación. El `400 text/plain` que `CORSMiddleware` devuelve a un preflight de origen no permitido ocurre antes de los handlers y queda fuera de la garantía; el escenario de CORS solo exige que no se autoricen cabeceras para ese origen.

**Alternativa descartada**: el envelope `{statusCode, message, errors?, timestamp}` que menciona `US-068`. Es incompatible con `RN-DA08` y `US-000d`, que exigen RFC 7807; se resuelve a favor de la regla de negocio y se conserva `errors[]` como extensión.

### D7. Validación estricta de entrada

- `BaseSchema` con `extra="forbid"`, `str_strip_whitespace=True`, `from_attributes=True`.
- `str_strip_whitespace` se aplica a los esquemas de texto libre. Los esquemas de credenciales (`password`) lo desactivan (`str_strip_whitespace=False`): los espacios al inicio o al final son parte de la contraseña y recortarlos la cambia en silencio.
- Números con `StrictInt`/`StrictFloat`: `"37"` no se acepta donde se espera un entero. Sin esto, Pydantic v2 convierte strings numéricos y `US-074` no se cumple.
- Strings no vacíos con `min_length=1`; emails con `EmailStr`.
- Las contraseñas validan **longitud en bytes UTF-8 ≤ 72** con un validador, no con `max_length`: Pydantic cuenta caracteres y una contraseña de 72 caracteres con acentos supera los 72 bytes que acepta bcrypt (ver D8). El mínimo es 8 caracteres. Una contraseña demasiado larga produce 400 con `errors[]`, nunca 500.
- Sanitización con `nh3.clean(text, tags=set(), attributes={}, strip_comments=True)` antes de persistir: elimina etiquetas y comentarios, deja texto plano. No se guarda HTML escapado — se guarda texto, y React escapa al renderizar.
- La sanitización aplica solo a campos de texto libre que define cada esquema, no a todos los `str`: email, password, tokens y códigos semánticos no pasan por `nh3`.
- `nh3` no elimina caracteres de control. Antes de persistir se filtran los de las categorías Unicode `Cc`/`Cf` salvo salto de línea y tabulación, según exige `http-api` ("sin etiquetas HTML ni caracteres de control").

**Alternativas**: `bleach` (sin mantenimiento desde 2023, con CVEs en su parser HTML); escapado con `html.escape` al persistir (produce doble escape cuando el frontend vuelve a escapar); regex `<[^>]*>` (falla con HTML malformado y no es una garantía de seguridad).

### D8. Contraseñas con `bcrypt` directo, no `passlib`

`security.py` usa la librería `bcrypt` con `gensalt(rounds=12)` y `checkpw`. No se usa `passlib`. El pin es `bcrypt>=5.1,<6`, verificado contra la última release (5.1.0) al momento de escribir el design.

- `hashpw` recibe los bytes UTF-8 de la contraseña; el schema (D7) garantiza ≤ 72 bytes. Desde `bcrypt` 5.0 ese límite es **obligatorio**: `hashpw` lanza `ValueError` en lugar de truncar en silencio. Sin la validación de D7, una contraseña larga sería un 500.
- `verify_password` envuelve `checkpw` en `try/except ValueError` y devuelve `False` ante un hash corrupto o de formato inválido, para que el login responda 401 y no 500.
- El hash resultante mide 60 caracteres, así que `CHAR(60)` del ERD se mantiene.

**Por qué**: `passlib` 1.7.4 (última release, 2020) no es compatible con `bcrypt>=4.1` — su detección de backend lee `bcrypt.__about__.__version__`, atributo que esa versión eliminó, y emite error o warning según el caso. Se documenta como desvío de la dependencia listada en `US-000a`.

**Alternativa**: fijar `bcrypt<4.1` para que `passlib` funcione. Rechazada: congela una librería criptográfica por un wrapper sin mantenimiento.

**Alternativa considerada para el límite de 72 bytes**: pre-hash SHA-256 y bcrypt del digest. Rechazada por ahora: agrega un paso criptográfico propio sin que las historias pidan contraseñas de más de 72 bytes; el validador de D7 es más simple y explícito.

### D9. JWT con `python-jose`, HS256

`security.py` expone `create_access_token` y `decode_token`. Claims: `sub` (id de usuario como string, porque el estándar exige string), `email`, `roles` (códigos, no IDs) y `exp`. Ventana por defecto: `ACCESS_TOKEN_EXPIRE_MINUTES` (30). Pin `python-jose[cryptography]>=3.5,<4`.

- `decode_token` pasa siempre `algorithms=["HS256"]`. Es obligatorio y no negociable: `python-jose` 3.5.0 arrastra un advisory sin fix (GHSA-3qf3-8w2g-rqmx, publicado en septiembre de 2026) en el que un atacante con la clave pública puede forjar tokens HS256 si la verificación no restringe algoritmos. Los avisos de DoS por compresión (CVE-2024-33664) y de confusión con claves OpenSSH ECDSA sí están corregidos desde 3.4.0, pero el de claves DER-encoded sigue abierto.
- `get_current_user` valida firma y expiración, carga el usuario con sus roles y falla con 401 RFC 7807 (con `WWW-Authenticate: Bearer`). El bearer se extrae con `HTTPBearer(auto_error=False)`: con `auto_error=True` FastAPI responde **403** cuando falta el header, y el contrato exige 401.
- `require_role(roles)` compara contra los roles **de la base**, no contra el claim, y falla con 403. El claim `roles` se mantiene para que el frontend pinte menús, pero no autoriza: así revocar un rol tiene efecto inmediato en lugar de esperar hasta 30 minutos a que expire el token.
- Aunque en este change ningún endpoint las usa, se escriben y se testean acá para que `auth-jwt-rbac` no tenga que diseñarlas.

**Alternativa evaluada**: `PyJWT` en lugar de `python-jose`. Es la alternativa que recomendaría si hubiera que reescribir esto, porque está mejor mantenida y no arrastra el advisory abierto. Se mantiene `python-jose` por continuidad con el stack de `docs/Descripcion.txt`; si en `hardening-delivery` el advisory sigue sin fix, se migra con un cambio de dos funciones.

**Por qué no cookies httpOnly en v1**: el frontend guarda los tokens en `localStorage` según `US-000e`; CORS queda con `allow_credentials=False` y la autenticación viaja en `Authorization`.

### D10. Alembic con convención de nombres y metadata centralizada

- `app/db/base.py` importa todos los modelos para que `target_metadata` vea el esquema completo.
- `MetaData(naming_convention=...)` para PK, FK, UNIQUE, CHECK e índices. Sin nombres deterministas, `alembic downgrade` deja constraints huérfanos y falla.
- Una sola migración inicial con las seis tablas. `downgrade()` hace `drop_table` en orden inverso a las FKs.
- Las seis tablas de este change no tienen columnas array ni decimales. `INTEGER[]` (`DetallePedido.personalizacion`) y `NUMERIC(10,2)` aparecen recién en los changes de pedidos y se declaran ahí con `sa_column=Column(...)`.
- `TIMESTAMPTZ` se obtiene con `DateTime(timezone=True)`; SQLModel lo mapea al tipo con zona y no hace falta `sa_column` para eso.
- Email: se guarda en minúsculas y la base lo garantiza con `CHECK (email = lower(email))` además del `UNIQUE`. La normalización en el servicio sola no impide un `INSERT` que la saltee; el índice de búsqueda que pide `identity-model` es el índice del `UNIQUE`.
- Las cuatro tablas de identidad llevan `created_at` y `updated_at`, aunque el ERD v5 no enumere `updated_at` en `roles`, `usuarios_roles` y `refresh_tokens`: `identity-model` lo exige como contrato.
- `usuarios_roles.usuario_id` y `refresh_tokens.usuario_id` usan `ON DELETE CASCADE`; `usuarios_roles.asignado_por_id` usa `ON DELETE SET NULL`. Sin ese `SET NULL`, borrar físicamente a un administrador que asignó roles falla por FK y contradice el escenario de eliminación física del spec.

### D11. Seed explícito e idempotente

`python -m app.db.seed` ejecuta `INSERT ... ON CONFLICT (codigo) DO NOTHING` para catálogos y, para el administrador, busca por email normalizado antes de crear.

- El orden es: roles → estados → formas de pago → administrador.
- El administrador se crea con `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `ADMIN_NOMBRE`; si falta alguna, aborta con el nombre de la variable faltante. No hay credenciales por defecto en el código: `backend/.env.example` documenta `admin@foodstore.com` / `Admin1234!` (los del ERD v5), pero el valor real sale del entorno.
- Reejecutar no pisa la contraseña de un administrador existente: eso convierte un seed en un reset de credenciales encubierto.
- El seed usa el mismo engine async que la app: `python -m app.db.seed` entra por `asyncio.run(main())` y escribe a través del UoW, sin un segundo camino de conexión.

### D12. Rate limiting con `slowapi`

`Limiter(key_func=get_remote_address)` inicializado en `core/config.py` y enganchado en `main.py`; handler de `RateLimitExceeded` que devuelve 429 RFC 7807 con `Retry-After`. En este change no hay límites declarados; `auth-jwt-rbac` los agrega con `@limiter.limit(...)`.

**Trade-off**: el storage por defecto es `memory://`, es decir, por proceso. Con varios workers el límite efectivo se multiplica. Se acepta en desarrollo y queda como pregunta abierta para el hardening.

### D13. Tests contra PostgreSQL real

`pytest` + `pytest-asyncio` + `httpx.ASGITransport`. Los tests que tocan base usan `TEST_DATABASE_URL` (base separada) y aplican migraciones una vez por sesión.

- **Aislamiento por `TRUNCATE`, no por `rollback`**: el UoW confirma con `commit()` real (D4), así que envolver el test en una transacción y revertirla no aísla nada. Un fixture `autouse` ejecuta `TRUNCATE usuarios, roles, usuarios_roles, refresh_tokens, estados_pedido, formas_pago RESTART IDENTITY CASCADE` antes de cada test. Es más lento que el rollback y es la única opción compatible con un commit real.
- **Engine por loop**: `app/core/database.py` crea el engine al importar, pero cada test de `pytest-asyncio` puede correr en un loop distinto y el pool queda atado al loop cerrado ("Future attached to a different loop"). El fixture de test construye su propio engine con `NullPool` y lo dispone al terminar; el engine de la app no se usa en tests.
- `ASGITransport(app=..., raise_app_exceptions=False)` para poder afirmar sobre el body del 500; con el valor por defecto el test relanza la excepción en vez de recibir la respuesta.
- `asyncio_mode = auto` y `asyncio_default_fixture_loop_scope = session` en `pytest.ini`.

**Por qué no SQLite**: `INTEGER[]`, `NUMERIC(10,2)`, `TIMESTAMPTZ` y las CTE recursivas de los changes siguientes no se comportan igual; un test verde en SQLite no prueba nada del motor real. El costo es exigir una base de test, y se documenta en el README.

## Risks / Trade-offs

| Riesgo | Mitigación |
|--------|-----------|
| Mezcla de nombres español/inglés confunde | Tabla de convenciones (D2) y revisión en el PR de cada change |
| `updated_at` con `onupdate` es del ORM: un `UPDATE` por SQL crudo no lo actualiza | Todo el acceso pasa por repositorios; se documenta y se evita SQL crudo |
| `slowapi` en memoria no escala a varios workers | Aceptado para dev; queda como pregunta abierta antes de desplegar |
| `passlib` roto con bcrypt 4.x | Se usa `bcrypt` directo (D8) |
| `alembic autogenerate` con SQLModel suele proponer diffs espurios en tipos y constraints | Naming convention + revisión manual de cada migración antes de commitear |
| Los tests de integración requieren PostgreSQL | `TEST_DATABASE_URL` en `.env.example` y paso explícito en el README |
| `SECRET_KEY` débil en desarrollo | Validación de longitud mínima al arrancar; el valor de ejemplo de `.env.example` se corrige a 64 caracteres para que copiarlo arranque |
| bcrypt 5.x rechaza contraseñas de más de 72 bytes | Validador de bytes en el schema (D7) antes de llamar a `hashpw` (D8) |
| `python-jose` con advisory abierto de confusión de algoritmos | `decode_token` fija `algorithms=["HS256"]`; migración a `PyJWT` evaluada en `hardening-delivery` |
| `slowapi` desarrollado contra Starlette 0.22 y FastAPI 0.167 exige Starlette ≥1.6 | Verificar el 429 end-to-end en la tarea 3.2; si falla, reemplazar por un limitador mínimo propio o fijar Starlette |
| `CORS_ORIGINS` en `.env.example` no es JSON y `pydantic-settings` parsea `list[str]` como JSON | Validator que acepta coma-separado o JSON; el `.env.example` documenta el formato aceptado |

## Migration Plan

1. Crear la base `foodstore` y la base `foodstore_test` en PostgreSQL local.
2. `pip install -r requirements.txt`.
3. Copiar `.env.example` a `.env` y completar `DATABASE_URL`, `SECRET_KEY` y `TEST_DATABASE_URL`.
4. `alembic upgrade head` sobre base vacía.
5. `python -m app.db.seed` dos veces seguidas: la segunda no debe cambiar conteos.
6. `uvicorn app.main:app --reload` y verificar `/docs`, `/redoc` y que una ruta inexistente devuelva RFC 7807.
7. `pytest`.

**Rollback**: `alembic downgrade -1` elimina las seis tablas. Es seguro en este punto porque ningún dato de negocio depende de ellas; a partir de `orders-creation` el rollback deja de ser trivial y cada change debe declarar su estrategia.

## Open Questions

- Almacenamiento de rate limiting para despliegue con más de un worker (Redis u otro backend): se decide en `hardening-delivery`, no cambia las specs.
- Si `roles` necesita una columna de nombre para mostrar en la UI o alcanza con el código: se resuelve en `users-admin`, cuando exista la pantalla que lo consume.
- Reutilización del email de un usuario con baja lógica: hoy el `UNIQUE` deja el email ocupado para siempre. Se implementa el índice único parcial (`WHERE deleted_at IS NULL`) solo si `users-admin` define que una cuenta eliminada puede volver a registrarse; hasta entonces rige el `UNIQUE` estricto y la decisión queda documentada acá.
