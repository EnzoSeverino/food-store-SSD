# Tasks

## 1. Contratos y ciclo de tokens (backend)

- [x] 1.1 Crear `app/modules/auth/schemas.py` con `RegisterRequest` (nombre/apellido 2–80, `EmailStr`, password 8–72, `extra="forbid"`), `LoginRequest`, `RefreshRequest`, `LogoutRequest`, `TokenResponse` y `UserResponse` (sin hashes); verificar con tests de Pydantic que un campo `rol` extra produce error y que el email se normaliza.
- [x] 1.2 Agregar en `app/core/security.py` la generación de refresh token opaco (UUID v4), su hash SHA-256 hex de 64 caracteres y el cálculo de `expires_in`; verificar con tests unitarios de longitud, unicidad y hash distinto del token.
- [x] 1.3 Implementar `app/modules/refreshtokens/service.py` (emitir, rotar con bloqueo `FOR UPDATE`, revocar, detectar replay y revocar todos los tokens activos) usando `UnitOfWork` sin `commit` en el servicio; verificar con tests de servicio sobre la base de test: rotación invalida el anterior, replay revoca todos y expirado no emite.
- [x] 1.4 Implementar `app/modules/auth/service.py` (registro con rol `CLIENT`, verificación de email duplicado incluyendo eliminados, login con verificación dummy para email inexistente y armado de `UserResponse` con roles vigentes); verificar con tests: hash bcrypt persistido, `409` por duplicado y mismo error interno para usuario/contraseña.

## 2. Endpoints de autenticación y RBAC

- [x] 2.1 Crear `app/modules/auth/router.py` con `POST /register` (`201`), `POST /login` (`200`), `POST /refresh` (`200`), `POST /logout` (`204`, Bearer) y `GET /me` (`200`, Bearer); registrarlo en `app/main.py`; verificar que `GET /openapi.json` lista las cinco rutas bajo `/api/v1/auth`.
- [x] 2.2 Cubrir los errores de contrato en tests de API: email duplicado `409`, password corta `400` con `errors`, campo de rol desconocido `400` y cuerpo inválido con el envelope RFC 7807; verificar con `pytest tests/modules/auth`.
- [x] 2.3 Cubrir el ciclo de sesión en tests de API: login válido con `expires_in=1800`, `401` idéntico para email inexistente y password incorrecta, rotación de refresh, replay que invalida todos los tokens, logout `204` y `/auth/me` sin `password_hash`; verificar que la suite de auth pasa completa.
- [x] 2.4 Ajustar `app/shared/dependencies.py` para distinguir token expirado de token inválido en el detalle del `401` sin cambiar la cabecera `WWW-Authenticate`; verificar con tests de token expirado, firma inválida y rol revocado en base (`403`).

## 3. Rate limiting

- [x] 3.1 Aplicar `@limiter.limit("5/15minutes")` a login y `@limiter.limit("3/hour")` a registro con el parámetro `request: Request`; verificar que una petición normal sigue respondiendo `200/201` y que la ruta documenta el límite en el código.
- [x] 3.2 Ajustar el handler de `RateLimitExceeded` para calcular `Retry-After` desde la ventana del límite (`900`/`3600`) conservando el envelope y el `type` de rate-limit; verificar con test unitario del handler que la cabecera es un entero positivo y el status `429`.
- [x] 3.3 Escribir tests de API de cuota: sexto login y cuarto registro reciben `429`, la cuota de una IP no afecta a otra (clientes ASGI con IPs distintas) y `limiter.reset()` aísla cada test; verificar con `pytest tests/modules/auth/test_rate_limit.py`.

## 4. Frontend de acceso

- [x] 4.1 Crear `shared/api/auth.ts` con los tipos `TokenResponse`/`AuthUserResponse` y las funciones `login`, `register`, `refresh`, `logout` y `me` sobre la instancia `api`; exportarlo desde `shared/api/index.ts`; verificar con tests que cada función llama la ruta y método correctos y propaga `ApiError`.
- [x] 4.2 Crear `features/auth/` con `LoginForm` y `RegisterForm` en TanStack Form, validación local (email, password ≥ 8, nombre/apellido 2–80), mapeo de `errors[{field,message}]` quitando el prefijo de ubicación y mensajes para `401`/`409`/`429`; verificar con tests de componente (validación no envía, errores por campo visibles y credenciales inválidas no revelan el campo).
- [x] 4.3 Implementar la secuencia de sesión en las mutaciones (`updateTokens` → `GET /auth/me` → `login(tokens, user)`, con `logout()` si `/me` falla) y el logout que revoca y limpia el store en `finally`; verificar con tests que el store queda hidratado tras login/registro y vacío tras logout.
- [x] 4.4 Reemplazar el contenido de `pages/login` y `pages/register` por la composición de sus features y navegar a `/` al completar la sesión; verificar con tests de página con `MemoryRouter` y `QueryClientProvider` que el envío exitoso navega y el fallido permanece en la página.

## 5. Verificación de integración

- [x] 5.1 Ejecutar la suite completa del backend (`pytest`) y del frontend (`npm run test` y `npm run typecheck`) y confirmar que no hay regresiones en los changes 01 y 02.
- [x] 5.2 Ejecutar un smoke manual documentado contra la base real: registro → `/auth/me` → refresh (el token anterior deja de servir) → replay (todos los tokens quedan revocados) → nuevo login → logout; verificar los códigos `201/200/401/204` observados.

## Workflow follow-up

- Archivar el change cuando la revisión de los artefactos y la implementación estén aprobadas.
- Sincronizar las specs `auth`, `rbac` y `rate-limiting` a `openspec/specs/` durante el archive.
