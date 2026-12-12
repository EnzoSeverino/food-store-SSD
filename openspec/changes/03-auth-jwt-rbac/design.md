# Design

## Context

Ver `proposal.md` para la motivación. El estado relevante heredado de los changes 01 y 02:

- `app/core/security.py` ya hashea con bcrypt (rounds 12) y emite/decodifica access tokens HS256 con `sub`, `email`, `roles` y `exp`; `ACCESS_TOKEN_EXPIRE_MINUTES=30` y `REFRESH_TOKEN_EXPIRE_DAYS=7` existen en `Settings`.
- `UnitOfWork` expone `usuarios`, `roles`, `usuarios_roles` y `refresh_tokens` como `BaseRepository[T]`; el commit/rollback es exclusivo del `UnitOfWork`.
- `get_current_user` valida el Bearer, carga el usuario y sus roles **desde la base**; `require_role(roles)` compara contra esos roles vigentes.
- `refresh_tokens` guarda solo `token_hash` (SHA-256, UNIQUE), `expires_at` y `revoked_at`; no hay `family_id` ni columna `used`.
- `slowapi` está configurado globalmente (`limiter`, `SlowAPIMiddleware`) y el handler de `RateLimitExceeded` ya devuelve el envelope RFC 7807 con `Retry-After`.
- El frontend tiene `api` (Axios con Bearer desde `authStore` y hook `onUnauthorized` sin cablear), `authStore` persistido con tokens + usuario, `LoginPage`/`RegisterPage` vacías, y TanStack Form/Query instalados.

## Goals / Non-Goals

**Goals:**

- Cerrar el ciclo de sesión completo con cinco endpoints y un servicio de refresh tokens testeable.
- Mantener las invariantes de seguridad: hash, respuesta indistinguible, rotación con detección de replay y autorización con roles vigentes.
- Reutilizar el envelope de error, el UoW y las dependencias existentes sin introducir un segundo mecanismo.
- Conectar los formularios de acceso al contrato real y dejar la sesión hidratada con `GET /auth/me`.

**Non-Goals:**

- Migraciones de esquema: el reuso se detecta con `revoked_at`, sin columnas nuevas.
- Bloqueo de cuentas `activo=false` (pertenece a `15 users-admin`).
- Guards de navegación, cola de refresh y mapeo global de errores (`04 app-shell-role-navigation`).
- Cambio de contraseña, perfil y asignación de roles a terceros (`05`, `15`).
- Cookies httpOnly o almacenamiento server-side del refresh token.

## Decisions

### 1. Módulos y responsabilidades

`app/modules/auth/` contiene `schemas.py`, `service.py` y `router.py`; `app/modules/refreshtokens/service.py` encapsula emisión, rotación, revocación y detección de reuso. El router de auth se registra en `app/main.py` bajo el `APIRouter(prefix="/api/v1")` existente, con prefijo interno `/auth`.

- **Alternativa descartada**: poner todo en `auth/service.py`. Separar el ciclo del refresh token permite testearlo aislado y deja el servicio de auth enfocado en credenciales.

### 2. Registro con `CLIENT` y respuesta de tokens

El registro valida `nombre`/`apellido` (2–80), `EmailStr` normalizado a minúsculas y `password` de 8–72 caracteres, crea `Usuario` + `UsuarioRol(CLIENT)` + refresh token en un solo `UnitOfWork` y responde `201` con `TokenResponse`. El rol nunca se lee del request y los schemas usan `extra="forbid"` para que un campo `rol` produzca `400`.

- **Límite de 72**: bcrypt trunca/raisea por encima de 72 bytes; validarlo evita un `500` y una falsa sensación de seguridad.
- **Decisión registrada con el usuario**: prevalece US-001 (auto-login) sobre la fila `201 UserResponse` de Integrador.txt.
- **Alternativa descartada**: devolver `UserResponse` y obligar a un login posterior; contradice el criterio de aceptación de US-001.

### 3. Login indistinguible y respuesta

Login busca el usuario por email normalizado incluyendo eliminados lógicamente, y siempre ejecuta `verify_password` (contra un hash dummy precalculado cuando el usuario no existe) antes de responder el mismo `401`. Responde `TokenResponse` (`access_token`, `refresh_token`, `token_type="bearer"`, `expires_in`).

- La respuesta no incluye el usuario: el frontend lo obtiene de `/auth/me`. Esto mantiene un único contrato de token y satisface la rehidratación de `04`.
- **Alternativa descartada**: incluir `user` en el login; duplica `UserResponse` y choca con el contrato de Integrador.txt.
- El chequeo de cuenta desactivada se omite a propósito (change 15).

### 4. Refresh token opaco, rotación y replay

Se genera un UUID v4 (`str(uuid.uuid4())`) y se persiste `sha256(token)` en `token_hash`. Refresh:

1. Busca por hash con `SELECT ... FOR UPDATE` para serializar dos refresh concurrentes del mismo token.
2. Si no existe → `401`.
3. Si `revoked_at` no es nulo → replay: revoca todos los tokens con `revoked_at IS NULL` del usuario y responde `401`.
4. Si `expires_at` pasó → `401` (sin emitir).
5. Si es válido → setea `revoked_at` del actual, crea uno nuevo con `expires_at = now + 7 días` y devuelve un par nuevo.

Para no perder la revocación por el rollback del `UnitOfWork`, los caminos de replay/expiración registran el estado y lanzan la excepción **después** de salir del contexto (o de un `uow.commit()` explícito), nunca dentro del `async with`.

- **Sin `family_id`**: el esquema archivado no lo tiene y `revoked_at` distingue un token rotado de uno vigente. Un token revocado presentado de nuevo es, por definición, reuso.
- **Trade-off del replay global**: revocar todo castiga al usuario legítimo si un cliente reintenta un refresh ya consumido por timeout; es la regla RN-AU05 y se acepta.
- **Alternativa descartada**: agregar `family_id`/`used` con migración; aumenta el change sin mejorar la detección posible con el esquema actual.

### 5. Contratos HTTP

| Método | Ruta | Auth | Body | Respuesta |
|--------|------|------|------|-----------|
| POST | `/api/v1/auth/register` | No | `{nombre, apellido, email, password}` | `201 TokenResponse` |
| POST | `/api/v1/auth/login` | No | `{email, password}` | `200 TokenResponse` |
| POST | `/api/v1/auth/refresh` | No | `{refresh_token}` | `200 TokenResponse` |
| POST | `/api/v1/auth/logout` | Bearer | `{refresh_token}` | `204` |
| GET | `/api/v1/auth/me` | Bearer | — | `200 UserResponse` |

`UserResponse` = `id, nombre, apellido, email, roles, created_at`, sin hashes. `TokenResponse.expires_in` = `ACCESS_TOKEN_EXPIRE_MINUTES * 60`.

- Logout exige Bearer según Integrador.txt; si el access token ya expiró, el cliente limpia la sesión local y el refresh token expira solo. El cableado del refresh automático antes de logout llega en `04`.
- **Alternativa descartada**: logout solo con refresh token (idempotente, sin Bearer); se aparta del contrato y permitiría revocar tokens ajenos con solo poseer el valor.

### 6. RBAC

No se crea un guard nuevo: `get_current_user` y `require_role` son el mecanismo. Se ajusta `get_current_user` para distinguir token expirado (`ExpiredSignatureError` → “Token expired”) de token inválido, conservando el `WWW-Authenticate: Bearer`. Los roles se siguen leyendo de la base en cada request, por lo que revocar/otorgar un rol surte efecto sin re-login.

### 7. Rate limiting

Se aplica `@limiter.limit("5/15minutes")` en login y `@limiter.limit("3/hour")` en registro, con `request: Request` en la firma (slowapi lo exige). El handler existente se ajusta para calcular `Retry-After` desde `exc.limit.limit.get_expiry()` (900 s y 3600 s) en lugar del valor fijo `1`; el envelope y el `type` de rate-limit no cambian. El almacenamiento es el default in-memory de slowapi (suficiente para desarrollo y tests); Redis queda fuera de alcance.

- El límite cuenta **peticiones**, no solo fallos: proteger el endpoint es el objetivo y el costo es que un login exitoso también consume cuota. Se documenta como comportamiento de la spec.
- Tests usan `limiter.reset()` y clientes ASGI con IPs distintas para aislar cuotas.

### 8. Frontend

- `shared/api/auth.ts` expone `login`, `register`, `refresh`, `logout` y `me` tipados con el envelope existente. `features/auth/` agrega `LoginForm` y `RegisterForm` con TanStack Form, y `useLogin`/`useRegister` como mutaciones de TanStack Query.
- Secuencia de sesión: `mutate → tokens → useAuthStore.updateTokens → GET /auth/me → useAuthStore.login(tokens, user)`. Si `/me` falla, se hace `logout()` y se muestra el error. Evita duplicar `UserResponse` en el login.
- Los errores por campo del envelope se normalizan quitando el prefijo de ubicación (`body.`/`query.`) para asociarlos al input; `401` de login muestra un mensaje único de credenciales inválidas; `429` muestra el mensaje de espera.
- Logout: la mutación llama al endpoint con el refresh token actual y, en `finally`, limpia el store (aunque falle la red).
- Se respeta FSD: `pages/login` y `pages/register` solo componen `features/auth`; `features/auth` importa `shared/api`, `shared/stores` y `shared/ui`.

### 9. Testing

- Backend: pruebas de servicio (hash, rotación, replay, expiración) y de API con httpx ASGI sobre la base de test: registro (201, rol, email duplicado, password corta, campo `rol`), login (éxito, 401 idéntico, 429), refresh (rotación, expirado, replay revoca todos), logout (204, 401 sin Bearer), `/me` (200 sin hash, 401).
- Frontend: Vitest + Testing Library sobre formularios (validación local, error por campo, `401` indistinguible, éxito guarda sesión) con `api` mockeada y `QueryClientProvider`/`MemoryRouter`.
- Se sigue usando la base PostgreSQL de test del change 01; no se agrega un contenedor ni una dependencia.

## Risks / Trade-offs

- **Replay global revoca sesiones legítimas** → se acepta por RN-AU05; los clientes deben serializar el refresh (la cola llega en `04`) y no reintentar un token ya consumido.
- **Refresh token en `localStorage`** → expuesto a XSS. Mitigación: contrato de `client-state` ya lo define así; se documenta que una cookie httpOnly requeriría cambios de CORS y de store, fuera de este change.
- **Límite por IP detrás de un proxy** → todos los clientes pueden compartir la IP del proxy. Mitigación: slowapi usa `request.client.host`; en despliegue se debe configurar el proxy para preservar la IP real (se documenta, no se implementa aquí).
- **Rate limit in-memory** → no se comparte entre workers y se reinicia con el proceso. Mitigación: es el default de desarrollo; Redis es una evolución posterior.
- **bcrypt y contraseñas > 72 bytes** → validación explícita para no devolver `500`.
- **`CLIENT` ausente en `roles`** → el registro fallaría por FK; mitigación: el seed de 01 ya lo crea y el deploy debe ejecutar `python -m app.db.seed` antes de exponer auth.

## Migration Plan

1. Desplegar backend y frontend juntos; no hay migración Alembic en este change.
2. Verificar que el seed de 01 se ejecutó (existe el rol `CLIENT`).
3. Rollback: retirar el router de auth de `app/main.py` y las rutas/feature del frontend; los refresh tokens emitidos quedan huérfanos hasta expirar, sin afectar al resto del esquema.

## Open Questions

Ninguna pendiente que cambie specs, enfoque o tareas.
