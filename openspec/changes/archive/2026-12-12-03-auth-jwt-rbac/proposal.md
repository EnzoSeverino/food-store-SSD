# Proposal

## Why

La fundación (changes 01 y 02) dejó el modelo de identidad, el hashing, la emisión de JWTs, `get_current_user`/`require_role`, el `authStore` y el cliente Axios, pero ningún endpoint de sesión existe todavía: el registro y el login son páginas vacías y no hay forma de obtener ni renovar un token. Sin esta capa, ningún módulo posterior puede autenticar usuarios ni proteger sus rutas, y las historias de acceso del EPIC 01 quedan sin contrato observable.

## What Changes

- Endpoint `POST /api/v1/auth/register`: crea el usuario con email normalizado y único, hashea la contraseña con bcrypt, asigna el rol `CLIENT` desde el servicio (nunca desde el request) y responde `201` con el par de tokens (auto-login, decisión registrada: prevalece US-001 sobre la fila de contrato de Integrador.txt).
- Endpoint `POST /api/v1/auth/login`: valida credenciales y responde `200` con access token HS256 de 30 min (`sub`, `email`, `roles`, `exp`), refresh token opaco de 7 días y `expires_in`; `email inexistente` y `password incorrecta` producen el mismo `401`.
- Ciclo de vida del refresh token persistido: emisión con hash SHA-256, rotación en `POST /auth/refresh` (revoca el presentado y emite uno nuevo), detección de reuso (presentar un token revocado revoca todos los tokens activos del usuario), y `POST /auth/logout` que revoca el refresh token actual y responde `204`.
- Endpoint `GET /api/v1/auth/me` que rehidrata la sesión devolviendo `UserResponse` (id, nombre, apellido, email, roles, created_at) sin exponer `password_hash`.
- Rate limiting con slowapi: login 5 requests por IP cada 15 minutos y registro 3 por IP cada hora, con `429` y `Retry-After` usando el envelope RFC 7807 existente.
- Enforcement del RBAC en los endpoints de auth: rutas públicas (register, login) sin token; refresh y logout según contrato; `/auth/me` protegido; `require_role` se mantiene como mecanismo único para rutas de rol.
- Frontend: formularios de login y registro con TanStack Form conectados a los nuevos endpoints, `login()` del `authStore` poblado con tokens + usuario vía `GET /auth/me`, manejo de errores de campo y de credenciales, y logout que revoca el refresh token y limpia la sesión local.
- Tests de backend (registro, login indistinguible, rotación/reuso, logout, me, límites) y de frontend (formularios y flujo de sesión).

## Capabilities

### New Capabilities

- `auth`: registro, login, emisión y rotación de refresh tokens, detección de reuso, logout, rehidratación de sesión (`/auth/me`) y formularios de acceso del SPA.
- `rbac`: autenticación obligatoria en rutas protegidas, respuesta 401/403, roles leídos de la base y verificación por `require_role`, con la frontera entre rutas públicas y privadas.
- `rate-limiting`: cuotas por IP en endpoints sensibles de autenticación, ventana, respuesta 429 y cabecera `Retry-After`.

### Modified Capabilities

<!-- Ninguna: el envelope de error y el 429 ya están especificados en http-api y no cambian de comportamiento. -->

## Impact

- **Backend**: `app/modules/auth/` (schemas, repository/service, router), `app/modules/refreshtokens/` (servicio de emisión/rotación/revocación), `app/shared/dependencies.py` (uso de roles y estado del usuario), `app/main.py` (registro del router y del limiter por endpoint), `app/core/security.py` (refresh opaco y hash), tests en `backend/tests/modules/auth/`.
- **Frontend**: `shared/api/auth.ts` (contratos tipados), `shared/api/index.ts`, `features/auth/` (formularios login/registro), `pages/login/`, `pages/register/`, `shared/stores/auth-store.ts` (poblado de usuario), tests de features y páginas.
- **Datos**: sin migración nueva; se reutilizan `usuarios`, `roles`, `usuarios_roles` y `refresh_tokens` del change 01 (el reuso se detecta con `revoked_at`, sin columnas adicionales).
- **APIs**: `/api/v1/auth/register`, `/login`, `/refresh`, `/logout`, `/me`.
- **Dependencias**: `slowapi`, `bcrypt` y `python-jose` ya están instalados; no se agregan paquetes.
- **Fuera de alcance**: asignación de roles a terceros (`15`), guards de navegación y refresh con cola (`04`), perfil y cambio de contraseña (`05`), bloqueo de cuentas desactivadas (`15`).
