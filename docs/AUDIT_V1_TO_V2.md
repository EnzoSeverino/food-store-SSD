# Auditoría Técnica Completa — Food Store v1 → v2

- **Fecha de auditoría:** 2026-12-24
- **Alcance:** Repositorio completo (`openspec/specs/` [31 specs], `openspec/changes/archive/` [18 changes], `docs/`, `backend/` [FastAPI + SQLModel + Alembic + 71 archivos de tests], `frontend/` [React 19 + TypeScript strict + Vite 8 + Tailwind v4 + TanStack Query/Form + Zustand + 111 archivos de tests], y proyecto de diseño en Stitch `Food Store Management System`).
- **Verificaciones ejecutadas (modo solo lectura):**
  - Frontend typecheck (`npx tsc --noEmit`): **0 errores**.
  - Frontend tests (`npx vitest run`): **111/111 archivos, 765/765 tests en verde** (duración: 115.6s; nota de rendimiento en `P2-12`).
  - Backend tests (`pytest`): no ejecutables dentro del entorno sandbox por depender de PostgreSQL local y el intérprete `.venv` externo; los hallazgos de backend se verificaron por lectura integral de 100% de `backend/app/`, `backend/alembic/versions/` y tests críticos (`README.md:534` documenta 88.61% de cobertura con `pytest --cov`).
  - Higiene de repositorio (`git ls-files`): `.env` no está versionado ni en el historial de git.
  - Diseño Stitch inspeccionado (solo lectura): proyecto `Food Store Management System` (`projects/3499595315412857673`) con **12 pantallas** y el Design System unificado (`Food Store — Unified Design System`: paleta Terracotta `#C23E19`, Alabaster `#F9F8F6`, tarjetas `#FFFFFF`, tipografías `Plus Jakarta Sans`, `Spline Sans`, `Spline Sans Mono`).

---

## 1. Resumen Ejecutivo

### Estado general de Food Store v1
Food Store v1 presenta una **base arquitectónica sorprendentemente ordenada y disciplinada** gracias al flujo Spec-Driven Development (18 changes archivados en 7 olas, 31 specs en `openspec/specs/`, 77/77 historias trazadas, 765 tests frontend pasando y 88.61% de cobertura declarada en backend). El modelo de dominio, el `UnitOfWork` con guardia automatizada de commits, los snapshots inmutables de pedidos, las respuestas RFC 7807 y los índices parciales de PostgreSQL constituyen un punto de partida sólido.

Sin embargo, **v1 NO está lista para producción ni para montar directamente el rediseño de Stitch sin un endurecimiento previo**: existen **12 hallazgos críticos (`P0`)** de seguridad y corrupción de datos/estado financiero, **19 hallazgos altos (`P1`)** que incluyen flujos rotos o deadlocks de negocio (como pedidos en efectivo/transferencia imposibles de confirmar), **14 hallazgos medios (`P2`)** de arquitectura, rendimiento, cobertura real y desacople UI, y **8 mejoras menores (`P3`)**. Adicionalmente, la integración real con MercadoPago Sandbox (CE-09/CE-11) fue diferida en `18-hardening-delivery`, dejando bugs reales sin detectar en la pasarela.

### Conteo de hallazgos por prioridad

| Prioridad | Cantidad | Foco principal |
|-----------|----------|----------------|
| **P0 - Crítico** | **12** | Bypass de cuentas desactivadas, fuga de refresh tokens, inconsistencias financieras/stock en pagos, IDOR de estado, tokens en `localStorage`, replay cross-user, bypass concurrente de último `ADMIN`, `imagen_url` insegura |
| **P1 - Alto** | **19** | Deadlock `EFECTIVO`/`TRANSFERENCIA`, brechas de sanitización contra specs, bugs de `StrictMode`/polling/confirmación, crashes 500 por borde, carreras en categorías/direcciones, cachés obsoletas |
| **P2 - Medio** | **14** | Acoplamiento lógica↔UI para Stitch, ausencia de tokens semánticos/code splitting, N+1, índices faltantes y drift Alembic, huecos críticos en tests, brecha de 12 pantallas Stitch vs 19 rutas |
| **P3 - Bajo** | **8** | Código muerto (`usePaymentStore`, `PlaceholderPage`, ruta `/` duplicada), limpieza de imports/exports, purga de `refresh_tokens`, detalles menores de UX y mojibake en specs |
| **Total** | **53** | — |

### Fortalezas principales de v1
1. **Unidad de Trabajo única verificada por test (`UnitOfWork` + `test_commit_hygiene.py`):** cero `commit()`/`rollback()` dispersos en servicios o repositorios.
2. **Descuento/restauración atómica de stock en SQL:** uso de `UPDATE ... WHERE (stock_cantidad + delta) >= 0 RETURNING` y bloqueo ordenado `lock_by_ids` sin deadlocks.
3. **Contratos HTTP uniformes:** prefijo `/api/v1`, errores RFC 7807 (`application/problem+json`) y `BaseSchema(extra="forbid")` que bloquea mass assignment de campos desconocidos y datos crudos de tarjeta (PCI SAQ-A).
4. **Snapshots históricos inmutables:** `nombre_snapshot`, `precio_snapshot` y `direccion_snapshot` (JSONB) protegen la integridad de pedidos históricos ante cambios o bajas del catálogo/direcciones.
5. **Frontend estrictamente tipado y testeado en comportamiento:** `strict: true` (0 errores de `tsc`), selectores atómicos en Zustand, aritmética de carrito en centavos enteros y 765 tests mayormente basados en roles/etiquetas accesibles (baja fricción al cambiar estilos si se conservan labels/roles).

### Los 5 riesgos más graves (atacar primero)
1. **Cuentas desactivadas conservan acceso completo a la API (`P0-01`):** `get_current_user` (`backend/app/shared/dependencies.py:41-50`) nunca valida `user.activo`. Un `ADMIN`, `STOCK` o `CLIENT` desactivado sigue operando todos los endpoints durante hasta 30 minutos.
2. **Inconsistencia financiera y sobreventa en MercadoPago (`P0-04`, `P0-05`):** los pedidos `PENDIENTE` no reservan stock, los webhooks no validan `monto` ni `external_reference`, una carrera entre `crear_pago` y el webhook puede degradar un pago `approved` a `in_process`/`pending`, un timeout marca `rejected` habilitando doble cobro, y `BackgroundTasks` en memoria pierde confirmaciones si el proceso cae tras responder `200 OK`.
3. **Fuga de refresh tokens + sesiones no revocadas al cambiar contraseña (`P0-02`, `P0-03`):** cada `POST /auth/refresh` emite y persiste **dos** refresh tokens activos (dejando uno huérfano válido 7 días), y `POST /users/me/password` no revoca ningún refresh token existente.
4. **Exfiltración de JWT en `localStorage` + replay de requests entre usuarios (`P0-07`, `P0-08`, `P0-11`):** ambos tokens viven en `localStorage` en el mismo origen que el SDK externo de MercadoPago; `session-refresh.ts` reintenta requests del Usuario A con el token del Usuario B tras un cambio de cuenta; y `sessionStorage` filtra el `pedidoId` de confirmación entre cuentas en la misma pestaña.
5. **Pedidos en `EFECTIVO` y `TRANSFERENCIA` bloqueados permanentemente (`P1-01`) + IDOR de estado en FSM (`P0-06`):** ninguna acción humana ni webhook puede confirmar pedidos no-MercadoPago (quedan atrapados en `PENDIENTE`), y `PATCH /pedidos/{id}/estado` revela el estado de pedidos ajenos antes de validar ownership.

---

## 2. Matriz de Hallazgos Priorizada

### `P0 - Crítico (Seguridad / Corrupción de datos / Bloqueantes)`

#### P0-01 · Usuarios desactivados mantienen acceso total a la API (bypass de RBAC)
- **Archivo:línea:** `backend/app/shared/dependencies.py:41-50,73-82`; `backend/app/modules/auth/router.py:54-58`
- **Problema concreto:** `get_current_user` y `get_optional_current_user` consultan `uow.usuarios.get_by_id(user_id)` en cada request autenticado (que solo filtra `deleted_at IS NULL`), pero **nunca verifican `user.activo`**. Tampoco `POST /api/v1/auth/refresh` verifica `user.activo` antes de emitir tokens.
- **Impacto:** Al desactivar un usuario comprometido o malicioso (`PATCH /admin/usuarios/{id}/estado` con `activo=false`), sus access tokens vigentes siguen ejecutando operaciones críticas (incluyendo `/admin/*`, `/productos`, `/pedidos`, `/pagos/crear`) hasta 30 minutos; además `get_optional_current_user` sigue exponiendo `stock_cantidad` y productos eliminados a un gestor `STOCK`/`ADMIN` desactivado.
- **Fix recomendado:** En `get_current_user` verificar `if not user.activo: raise ForbiddenError("Cuenta desactivada")` (o `UnauthorizedError` uniforme); en `get_optional_current_user` retornar `None` (o rechazar) si `not user.activo`; en `POST /auth/refresh` rechazar con `403`/`401` si `not user.activo`. Agregar tests de integración que prueben llamadas a rutas protegidas y `/auth/refresh` inmediatamente después de desactivar la cuenta.

#### P0-02 · Doble emisión y fuga permanente de refresh tokens activos en `POST /api/v1/auth/refresh`
- **Archivo:línea:** `backend/app/modules/auth/router.py:50,58`; `backend/app/modules/refreshtokens/service.py:111-112`; `backend/app/modules/auth/service.py:84-101`
- **Problema concreto:** `refresh()` llama a `rotate_refresh_token()` (que revoca el token viejo e **inserta un nuevo `RefreshToken` activo** en `refreshtokens/service.py:112`), pero luego descarta `outcome.issued.token` y llama a `issue_session_tokens()`, el cual invoca `issue_refresh_token()` **una segunda vez** (`auth/service.py:90`).
- **Impacto:** Cada rotación persiste **2 refresh tokens activos** en `refresh_tokens`: uno se devuelve al cliente y el otro queda huérfano, activo y sin revocar durante 7 días (incluso después de que el usuario haga `logout` con el token retornado). Multiplica la superficie de ataque y ensucia la tabla `refresh_tokens`.
- **Fix recomendado:** Crear un helper `build_token_response(user, roles, refresh_token=outcome.issued.token)` que solo firme el `access_token` y reutilice `outcome.issued.token` sin emitir un segundo refresh token. Agregar test en `test_auth_session.py` que afirme `COUNT(*) WHERE revoked_at IS NULL == 1` tras rotar.

#### P0-03 · Cambio de contraseña no revoca refresh tokens activos ni aplica rate limiting
- **Archivo:línea:** `backend/app/modules/users/service.py:47-63`; `backend/app/modules/users/router.py:30-37`
- **Problema concreto:** `change_password()` actualiza `password_hash`, pero **nunca llama a `revoke_all_active(uow, usuario_id=user.id)`** (a diferencia de `admin/service.py:93,115` y de lo planificado en `docs/CHANGES.md:227` / US-063). Además, `POST /api/v1/users/me/password` carece de `@limiter.limit(...)` y `update_profile()` (`users/service.py:24-44`) permite cambiar `email` sin pedir contraseña ni revocar sesiones.
- **Impacto:** Si un atacante obtuvo un refresh token y la víctima cambia su contraseña para recuperarse, el atacante conserva acceso renovable por hasta 7 días. Sin rate limit, un token de acceso robado permite fuerza bruta online sobre `current_password`.
- **Fix recomendado:** Llamar a `revoke_all_active(uow, usuario_id=user.id)` dentro del mismo `UoW` en `change_password()` (y opcionalmente emitir un nuevo par de tokens o forzar re-login en frontend), añadir `@limiter.limit("5/15minutes")` a `POST /users/me/password`, y exigir `current_password` (o revocar tokens) cuando cambie `email`.

#### P0-04 · Webhook y flujo de pagos MercadoPago: sin validación de monto/referencia, downgrade de estado y pérdida de eventos en `BackgroundTasks`
- **Archivo:línea:** `backend/app/modules/pagos/service.py:140-153,194-230`; `backend/app/modules/pagos/gateway.py:14-23,63-67`; `backend/app/modules/pagos/router.py:95-113`
- **Problema concreto:**
  1. `procesar_notificacion_pago` consulta la orden en MercadoPago (donde `gateway.py:162` parsea `monto`), pero **nunca valida `result.monto == pago.monto`** ni `result.external_reference == str(pago.pedido_id)` antes de aprobar/confirmar el pedido.
  2. No existe guarda monotónica de estado en `Pago`: en `crear_pago` UoW #2 (`pagos/service.py:141-152`), si un webhook ya marcó `pago.mp_status = "approved"`, el retorno tardío de `crear_orden` (`in_process`/`pending`) **sobrescribe `"approved"` hacia atrás**.
  3. `_STATUS_MAP` (`gateway.py:14-23`) omite `"approved"`, `"rejected"`, `"refunded"` y `"charged_back"`; cualquier estado no mapeado cae a `"pending"` (`gateway.py:67`), pudiendo degradar un pago aprobado o violar el índice único parcial `uq_pagos_pedido_intento_activo`.
  4. `post_webhook` (`pagos/router.py:111`) procesa en `BackgroundTasks` en memoria tras devolver `200 OK`: si el worker se reinicia o cae, MercadoPago da la notificación por entregada y la confirmación se pierde definitivamente.
- **Impacto:** Confirmación de pedidos por montos menores al total, corrupción de estado de pagos (`approved` degradado a `pending`/`in_process`) y cobros reales en MercadoPago cuyos pedidos nunca se confirman.
- **Fix recomendado:** (1) Validar `result.monto == pago.monto` y `result.external_reference == str(pago.pedido_id)` antes de aprobar; (2) bloquear transiciones desde estados terminales (`approved`/`rejected`/`cancelled`) en `crear_pago` UoW #2 y en `procesar_notificacion_pago`; (3) completar `_STATUS_MAP` y manejar `refunded`/`charged_back` explícitamente sin fallback silencioso a `"pending"`; (4) persistir las notificaciones en una tabla `webhook_events` / cola durable (outbox o Celery/ARQ/pg-boss) antes de responder `200 OK`, con job de reconciliación para intentos `pending`/`in_process` vencidos.

#### P0-05 · Sobrevuelo de stock sin reserva y riesgo de doble cobro en timeouts de pasarela
- **Archivo:línea:** `backend/app/modules/pedidos/service.py:100,130-137,345-346`; `backend/app/modules/pagos/service.py:35-56,128-136,203-205`; `backend/alembic/versions/f6a7b8c9d0e1_create_pagos_table.py:50-56`
- **Problema concreto:**
  1. `crear_pedido` bloquea `productos` y verifica stock, pero **no reserva ni descuenta stock** (recién se descuenta en `PENDIENTE -> CONFIRMADO`). Varios clientes pueden crear pedidos `PENDIENTE` por la última unidad y pagar en MercadoPago; solo el primero confirma, mientras los demás reciben cargo aprobado en MP y `confirmar_pedido_por_pago` (`pagos/service.py:53-55`) traga `ConflictError` dejando un `Pago(approved)` sobre un `Pedido(PENDIENTE)` sin reembolso ni estado de incidencia.
  2. Si `gateway.crear_orden()` sufre timeout tras ejecutarse en MP, `pagos/service.py:128-136` marca el intento como `"rejected"` (`mp_payment_id=None`). El cliente puede reintentar generando otra `idempotency_key` (doble cobro) y el webhook del primer cobro no encuentra el intento porque `get_active_for_pedido` solo busca `('pending','in_process')`.
  3. La tabla `pagos` carece de índice único parcial `WHERE mp_status = 'approved'`, permitiendo múltiples pagos aprobados para el mismo `pedido_id`.
- **Impacto:** Cobros reales a clientes sin pedido confirmado, doble cobro ante timeouts de red y ausencia total de reconciliación/reembolso automático.
- **Fix recomendado:** Implementar reserva temporal de stock (TTL p.ej. 15 min con expiración automática de pedidos `PENDIENTE`) o flujo explícito de reembolso automático + estado `REQUIERE_REEMBOLSO` ante `ConflictError` en confirmación; ante timeout en `crear_orden`, dejar el intento en estado `uncertain`/`in_process` y reconciliar consultando MP por `external_reference` antes de permitir reintento; agregar índice único parcial `uq_pagos_pedido_aprobado ON pagos(pedido_id) WHERE mp_status = 'approved'`.

#### P0-06 · IDOR / Oráculo de estado en `PATCH /api/v1/pedidos/{id}/estado`
- **Archivo:línea:** `backend/app/modules/pedidos/service.py:310-338`
- **Problema concreto:** `avanzar_estado()` evalúa `es_transicion_valida(estado_actual, objetivo)` y devuelve `409` con el mensaje literal `"Cannot transition order from {estado_actual} to {objetivo}"` o `"Order in terminal state {estado_actual}..."` (`:324-327`) **antes** de verificar roles permitidos (`:332-335`) y ownership (`pedido.usuario_id != actor.id` en `:336-337`).
- **Impacto:** Cualquier usuario autenticado con rol `CLIENT` puede enumerar IDs secuenciales de pedidos ajenos enviando `PATCH /api/v1/pedidos/{id}/estado` y descubrir el estado exacto de cada pedido del sistema (`PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`).
- **Fix recomendado:** Verificar ownership/alcance de rol (`CLIENT` sobre pedido ajeno → `403` o `404` uniforme) **inmediatamente después** de cargar `pedido` (línea 312), antes de validar la transición o exponer `estado_actual` en mensajes de error.

#### P0-07 · Almacenamiento de `accessToken` y `refreshToken` en `localStorage`
- **Archivo:línea:** `frontend/src/shared/stores/auth-store.ts:32,69-77`
- **Problema concreto:** `useAuthStore` persiste `accessToken`, `refreshToken` y datos PII (`id`, `nombre`, `email`, `roles`) en texto plano en `localStorage["food-store-auth"]`. (Aunque el spec v1 `client-state/spec.md:11` lo definió así para el MVP, representa una vulnerabilidad arquitectónica crítica para v2.)
- **Impacto:** Cualquier XSS o script de terceros ejecutándose en el mismo origen (incluyendo scripts externos cargados por `@mercadopago/sdk-react` o extensiones comprometidas) puede robar ambos tokens y mantener acceso persistente durante 7 días.
- **Fix recomendado:** En v2 migrar el `refresh_token` a una cookie `HttpOnly; Secure; SameSite=Lax` (o `Strict`) emitida por `/auth/login`, `/auth/register` y `/auth/refresh` (con protección CSRF si `SameSite=Lax`, y `allow_credentials=True` + orígenes estrictos en CORS), mantener el `access_token` exclusivamente en memoria en `authStore` y rehidratar al arrancar vía `/auth/refresh` + `/auth/me`.

#### P0-08 · Replay de peticiones entre usuarios y reenvío de Bearer token tras logout durante refresh concurrente
- **Archivo:línea:** `frontend/src/shared/api/session-refresh.ts:58-67`; `frontend/src/shared/api/client.ts:64-73,105-113`; `frontend/src/shared/api/session-refresh.test.ts:207-239`
- **Problema concreto:** Cuando `refresh()` resuelve después de que el usuario cerró sesión o cambió de cuenta (`getSession().refreshToken !== refreshToken`), `renew()` omite `updateTokens()`, pero **devuelve `true` igualmente** (`session-refresh.ts:67`). Esto hace que `client.ts:113` reintente la petición original:
  - Si hubo cambio de cuenta (Usuario A → Usuario B), el request (incluyendo mutaciones) del Usuario A se reenvía con el **`Authorization: Bearer` del Usuario B** (comportamiento erróneamente consagrado como esperado en `session-refresh.test.ts:207-239`).
  - Si hubo logout (`getAccessToken() === null`), `client.ts:67-70` **no elimina el header `Authorization` previo** de `config.headers`, reenviando el token viejo del Usuario A tras cerrar sesión.
- **Impacto:** Ejecución no intencionada de mutaciones o lecturas de un usuario bajo la identidad de otro (cross-user replay) y fugas de sesión post-logout.
- **Fix recomendado:** Retornar `false` en `session-refresh.ts:60-67` cuando `getSession().refreshToken !== refreshToken`; en `client.ts:67-70` ejecutar `config.headers.delete('Authorization')` cuando `!token`; corregir el test en `session-refresh.test.ts:207-239` para exigir rechazo del reintento.

#### P0-09 · Bypass concurrente de la guarda de último `ADMIN` activo
- **Archivo:línea:** `backend/app/modules/admin/repository.py:111-124`; `backend/app/modules/admin/service.py:77-92`
- **Problema concreto:** `get_active_admin_ids_for_update()` utiliza `.with_for_update(of=Usuario)` (`admin/repository.py:121`), bloqueando únicamente filas de `usuarios` y **no** de `usuarios_roles`. En `actualizar_usuario()`, si dos `ADMIN` se quitan el rol `ADMIN` mutuamente de forma concurrente sin cambiar `nombre`/`apellido`/`email`, `BaseRepository.update` no ensucia columnas de `usuarios` y solo ejecuta `DELETE FROM usuarios_roles`. Bajo `READ COMMITTED` en PostgreSQL, el segundo query `FOR UPDATE OF usuarios` no re-evalúa los cambios en la tabla no bloqueada `usuarios_roles`.
- **Impacto:** Dos peticiones concurrentes pueden dejar el sistema con **0 administradores activos**, bloqueando toda la administración del sistema.
- **Fix recomendado:** Bloquear ambas tablas (`with_for_update()` sin `of=Usuario`) o tomar un `pg_advisory_xact_lock` específico para mutaciones del rol `ADMIN`, y agregar un test concurrente con `asyncio.Barrier` en `test_admin_users_guards.py`.

#### P0-10 · `imagen_url` sin validación de esquema (`javascript:`/`data:`) y corrupción silenciosa de URLs y textos con `&` por `nh3.clean`
- **Archivo:línea:** `backend/app/modules/productos/schemas.py:25,36`; `backend/app/modules/productos/service.py:347,390`; `backend/app/shared/sanitize.py:11-18`; `frontend/src/pages/gestion-productos/ui/GestionProductosPage.tsx:201,207`
- **Problema concreto:**
  1. `imagen_url` solo valida `SanitizedStr(min_length=1, max_length=500)` sin restringir protocolo (`http://` / `https://`). Payloads como `javascript:alert(1)` o `data:image/svg+xml,...` se persisten sin rechazo.
  2. `nh3.clean(value, tags=set(), ...)` (`sanitize.py:13`) codifica entidades HTML: convierte `&` en `&amp;`, rompiendo URLs legítimas con query params (`?w=800&q=80` → `?w=800&amp;q=80`) y textos legítimos (`"Mac & Cheese"` → `"Mac &amp; Cheese"`, que React vuelve a escapar mostrando `&amp;` literal).
- **Impacto:** Riesgo de XSS/protocol injection en URLs de productos y corrupción silenciosa de datos reales (imágenes rotas y textos con entidades HTML visibles en la UI).
- **Fix recomendado:** Validar `imagen_url` con `pydantic.AnyHttpUrl` / validador explícito de esquema `http`/`https` (sin pasar URLs por `nh3.clean`); para texto libre JSON, desescapar entidades seguras (`html.unescape`) solo después de `nh3.clean` (o eliminar etiquetas y caracteres de control sin HTML-entitizar `&`, dado que React escapa HTML al renderizar) y prohibir `<`/`>` residuales.

#### P0-11 · Fuga de `pedidoId` de confirmación de checkout entre usuarios en el mismo navegador
- **Archivo:línea:** `frontend/src/features/checkout/model/confirmation-storage.ts:1,49-65`; `frontend/src/features/auth/model/use-logout.ts:18-23`; `frontend/src/app/session.ts:41-44`; `frontend/src/pages/checkout/ui/CheckoutPage.tsx:45-53,114-123`
- **Problema concreto:** `confirmation-storage.ts` guarda `food-store-checkout-pedido-id` en `sessionStorage` sin asociarlo a un `userId`, y ni `useLogout`, ni `useLogin`, ni `expire()` en `app/session.ts` lo borran. Si el Usuario A completa un pedido, cierra sesión y el Usuario B entra a `/checkout` con carrito vacío en la misma pestaña, `CheckoutPage` solicita `GET /api/v1/pedidos/<id_usuario_A>`.
- **Impacto:** Si el Usuario B es `CLIENT`, recibe un error `403` inesperado y se filtra la existencia del ID; si el Usuario B es `ADMIN`, **se renderiza en pantalla la confirmación completa y el `direccion_snapshot` del pedido del Usuario A** como si fuera propio.
- **Fix recomendado:** Centralizar un helper `clearSessionState()` llamado en `useLogout`, `useLogin`, `useRegister` y `expire()` que ejecute `clearConfirmationPedidoId()`, `queryClient.clear()`, cierre drawer/sidebar y (si aplica en v2) limpie o particione el carrito por usuario; además guardar `{ pedidoId, userId }` en `sessionStorage` y descartar si `userId !== currentUser.id`.

#### P0-12 · Dependencia `python-jose` abandonada con CVEs + ausencia de rate limiting en `/auth/refresh` y `/pagos/crear` + limitador en memoria no proxy-aware
- **Archivo:línea:** `backend/requirements.txt:9`; `backend/app/core/security.py:9,30-52`; `backend/app/core/rate_limit.py:7`; `backend/app/modules/auth/router.py:47`; `backend/app/modules/pagos/router.py:30`
- **Problema concreto:**
  1. `python-jose` (`requirements.txt:9`) está abandonada y posee CVEs conocidos (`CVE-2024-33663`, `CVE-2024-33664`). Además `create_access_token` (`security.py:40-45`) omite claims estándar (`iat`, `jti`, `iss`, `aud`, `type`).
  2. `POST /api/v1/auth/refresh` y `POST /api/v1/pagos/crear` no tienen `@limiter.limit(...)` y `Limiter(key_func=get_remote_address)` (`rate_limit.py:7`) no declara límite global por defecto (`default_limits`), usa memoria local (se reinicia con cada deploy y no se comparte entre workers) y detrás de un reverse proxy (Render/Railway/Nginx/Cloudflare) agrupa a todos los usuarios bajo la IP del proxy.
- **Impacto:** Exposición a vulnerabilidades de dependencia en librería JWT crítica, abuso de endpoints de pago/refresh (creación masiva de órdenes en MercadoPago) y rate limiting inefectivo o DoS autoinfligido en producción detrás de proxy.
- **Fix recomendado:** Migrar de `python-jose` a `PyJWT[crypto]` (`>=2.9`), incluir `iat`, `jti`, `iss`, `aud` en access tokens, configurar `default_limits` + límites explícitos en `/auth/refresh`, `/pagos/crear` y `/users/me/password`, usar backend Redis (`storage_uri`) y extraer IP confiable solo desde proxies confiables configurados.

---

### `P1 - Alto (Bugs funcionales / Contratos rotos / Faltantes clave vs specs)`

#### P1-01 · Deadlock de negocio/spec: pedidos en `EFECTIVO` y `TRANSFERENCIA` quedan atrapados en `PENDIENTE` para siempre
- **Archivo:línea:** `backend/app/modules/pedidos/fsm.py:20-29`; `backend/app/modules/pedidos/service.py:329-330`; `backend/app/modules/pagos/service.py:83-92`; `backend/app/db/seed.py:31-35`; `openspec/specs/pedidos/spec.md:78`; `openspec/specs/pedido-fsm/spec.md:101`; `openspec/specs/pagos/spec.md:49-52`
- **Problema concreto:** `seed.py` habilita `EFECTIVO` y `TRANSFERENCIA`, `POST /pedidos` permite crearlos en `PENDIENTE`, `POST /pagos/crear` rechaza todo lo que no sea `MERCADOPAGO` (`400`), y `PATCH /pedidos/{id}/estado` prohíbe `PENDIENTE -> CONFIRMADO` para todo actor humano (incluso `PEDIDOS`/`ADMIN`, devolviendo `409`).
- **Impacto:** Ningún pedido en efectivo o transferencia puede avanzar jamás a `CONFIRMADO` → `EN_PREP` → `EN_CAMINO` → `ENTREGADO`; la única salida posible es `CANCELADO`. Contradicción directa entre las specs de pedidos, pagos y FSM.
- **Fix recomendado:** Actualizar la spec `pedido-fsm` y `fsm.py`/`service.py` para permitir `PENDIENTE -> CONFIRMADO` a `PEDIDOS`/`ADMIN` **solo cuando `pedido.forma_pago_codigo != "MERCADOPAGO"`** (manteniendo el bloqueo humano estricto para `MERCADOPAGO`, que sigue siendo exclusivo de `SISTEMA`/webhook), o bien deshabilitar `EFECTIVO`/`TRANSFERENCIA` si no forman parte del negocio.

#### P1-02 · `POST /api/v1/auth/login` permite iniciar sesión a usuarios con soft-delete (`deleted_at IS NOT NULL`)
- **Archivo:línea:** `backend/app/modules/auth/service.py:65-81` (vs `openspec/specs/identity-model/spec.md:107` y `persistence/spec.md:35`)
- **Problema concreto:** `authenticate_user` llama a `find_user_by_email(uow, email, incluir_eliminados=True)` y solo verifica `user.activo`, nunca `user.deleted_at is not None`.
- **Impacto:** Un usuario eliminado lógicamente con `activo=True` puede autenticarse y emitir tokens (y luego `get_current_user` lo rechaza con 401 porque `get_by_id` sí filtra `deleted_at IS NULL`, provocando un bucle de login/401).
- **Fix recomendado:** Filtrar `user.deleted_at is not None` en `authenticate_user` (ejecutando `verify_password(..., DUMMY_PASSWORD_HASH)` y devolviendo el mismo `401` indistinguible de credenciales inválidas).

#### P1-03 · Brecha contra `http-api/spec.md`: falta sanitización HTML y de caracteres de control en registro, perfil y configuración
- **Archivo:línea:** `backend/app/modules/auth/schemas.py:11-12`; `backend/app/modules/users/schemas.py:9-10`; `backend/app/modules/configuracion/schemas.py:12-13`; `backend/app/modules/configuracion/catalog.py:69-75` (vs `openspec/specs/http-api/spec.md:83`)
- **Problema concreto:** `RegisterRequest.nombre/apellido`, `UpdateProfileRequest.nombre/apellido` y `ConfiguracionItemUpdate.valor` usan `str` en lugar de `SanitizedStr` (y `normalize_text` en `catalog.py` solo hace `.strip()`). En particular, `mensaje_sistema` se muestra a clientes.
- **Impacto:** Violación directa de `http-api/spec.md:83` ("Todo string de texto libre recibido SHALL normalizarse y MUST almacenarse sin etiquetas HTML ni caracteres de control"). Etiquetas HTML y caracteres `Cc`/`Cf` (como overrides bidireccionales) se persisten sin limpiar.
- **Fix recomendado:** Usar `SanitizedStr` en `RegisterRequest`, `UpdateProfileRequest` y textos de `ConfiguracionItemUpdate` (junto con el fix de `nh3` de `P0-10`), y agregar tests de sanitización en `test_auth_routes.py`, `test_users_routes.py` y `test_configuracion_routes.py`.

#### P1-04 · Política de contraseña mínima mide bytes UTF-8 en vez de caracteres y frontend omite el límite de 72 bytes
- **Archivo:línea:** `backend/app/shared/schemas.py:32-37`; `frontend/src/features/auth/model/validation.ts:15-23`; `frontend/src/features/profile/model/validation.ts:15-23` (vs `openspec/specs/auth/spec.md:21-23`)
- **Problema concreto:** `PasswordSchema.validate_password_bytes` evalúa `len(value.encode("utf-8")) < 8` en lugar de `len(value) < 8`, permitiendo contraseñas de 2 emojis (`"😀😀"`, 8 bytes) o 4 caracteres acentuados (`"áéíó"`, 8 bytes). En paralelo, el frontend no valida el tope de 72 bytes de bcrypt.
- **Impacto:** Acepta contraseñas de 2–4 caracteres en backend y deja pasar contraseñas >72 bytes en frontend hasta recibir un 400 en inglés del servidor.
- **Fix recomendado:** En `schemas.py:33` validar `if len(value) < 8:` para el mínimo (manteniendo `len(value.encode("utf-8")) > 72` para el máximo bcrypt); replicar el chequeo de `new TextEncoder().encode(value).length <= 72` en la validación compartida de frontend.

#### P1-05 · `get_optional_current_user` degrada silenciosamente tokens expirados a `200 OK` público, rompiendo el auto-refresh en paneles `STOCK`/`ADMIN`
- **Archivo:línea:** `backend/app/shared/dependencies.py:53-82`; `backend/app/modules/productos/router.py:48-97`
- **Problema concreto:** Cuando llega un `Authorization: Bearer <token_expirado>` a `GET /api/v1/productos` o `GET /api/v1/productos/{id}`, `get_optional_current_user` captura `ExpiredSignatureError` y retorna `None`. El endpoint responde `200 OK` con `PublicProductListResponse` (sin `stock_cantidad` ni productos inactivos/eliminados).
- **Impacto:** Si el access token de un gestor `STOCK` o `ADMIN` expira (30 min) mientras trabaja en `/gestion/productos` o `/gestion/stock`, Axios nunca recibe `401`, el refresh automático jamás se dispara y la vista de gestión se rompe silenciosamente (`stock_cantidad` llega `undefined` y desaparecen productos inactivos/eliminados).
- **Fix recomendado:** Separar endpoints de lectura de gestión autenticados (`GET /api/v1/gestion/productos` con `require_role(["STOCK", "ADMIN"])` que siempre responda `401` ante token expirado) o hacer que `get_optional_current_user` lance `401` si se envió cabecera `Authorization` inválida/expirada (y solo retorne `None` cuando no hay cabecera).

#### P1-06 · `POST /api/v1/pedidos/validar` ignora `exclusiones`, incluye productos inválidos en el `subtotal` y `cantidad` carece de cota máxima
- **Archivo:línea:** `backend/app/modules/pedidos/service.py:502-589`; `backend/app/modules/pedidos/schemas.py:23,184-185` (vs `openspec/specs/pre-checkout/spec.md:11`)
- **Problema concreto:** `ValidarItemRequest` acepta `exclusiones`, pero `validar_pedido()` jamás verifica que pertenezcan al producto ni sean removibles (`es_removible=True`); además suma `precio_actual * cantidad_solicitada` al `subtotal` incluso para productos `eliminado`, `no_disponible` o `stock_insuficiente` (`:532`). Finalmente, `cantidad: StrictIntField = Field(ge=1)` no tiene `le=...`, permitiendo overflow de `Numeric(10, 2)` (500).
- **Impacto:** Pre-checkout responde `valido: true` con exclusiones inválidas y luego `POST /pedidos` falla con `400`; totales mostrados en pre-checkout incluyen ítems no comprables; cantidades enormes provocan `500 DataError`.
- **Fix recomendado:** Validar `exclusiones` con `uow.productos.removable_ingredient_ids_for` en `validar_pedido()`, excluir ítems con problemas del `subtotal` (o documentar explícitamente), y agregar `le=1000` (o límite de negocio) a `ItemPedidoRequest.cantidad` y `ValidarItemRequest.cantidad`.

#### P1-07 · `MercadoPagoSdkGateway` hardcodea `type: "credit_card"` rompiendo débito y falta validación E2E real en Sandbox
- **Archivo:línea:** `backend/app/modules/pagos/gateway.py:115-120`; `frontend/src/features/payments/ui/CardPaymentPanel.tsx:49-58`; `README.md:511,528`
- **Problema concreto:** `_build_order_payload` envía siempre `"type": "credit_card"` independientemente de si el usuario paga con tarjeta de débito (`debit_card`, p.ej. `debvisa`/`debmaster` en Argentina), y `CardPaymentPanel` no reenvía `formData.payment_type_id`. Adicionalmente, CE-09/CE-11 quedaron diferidos en v1 sin prueba E2E real contra MercadoPago Sandbox.
- **Impacto:** Pagos con tarjeta de débito fallan en MercadoPago Orders API; riesgo alto de incompatibilidades de contrato con el SDK real (`mercadopago>=3.7`) no cubiertas por `FakeMercadoPagoGateway`.
- **Fix recomendado:** Aceptar `payment_type_id: Literal["credit_card", "debit_card", "prepaid_card"]` en `CrearPagoRequest` desde el Brick y enviarlo como `payment_method.type`; ejecutar una prueba E2E real en Sandbox (con túnel HTTPS temporal tipo ngrok/Cloudflare Tunnel para webhook) como criterio de cierre del Bloque 1.

#### P1-08 · `SessionBootstrap` queda anulado bajo React `<StrictMode>` y sufre carrera de resurrección de sesión al hacer logout
- **Archivo:línea:** `frontend/src/app/providers/session-bootstrap.tsx:13-49`; `frontend/src/app/bootstrap.tsx:32` (vs `openspec/specs/http-client/spec.md:102,118`)
- **Problema concreto:** `bootstrap.tsx:32` monta `<App />` dentro de `<StrictMode>`. En el montaje 1, `SessionBootstrap` marca `ran.current = true` y dispara `me()`; el desmontaje simulado de StrictMode pone `active = false`; el remontaje 2 sale inmediatamente por `if (ran.current) return`. Cuando resuelve `me()` del montaje 1, `active` es `false` y **`setUser()` nunca se ejecuta**. En producción (sin StrictMode), si el usuario cierra sesión mientras `me()` está en vuelo, `setUser()` reescribe `user` en `authStore` y `localStorage` dejando un estado corrupto `(accessToken: null, user: oldUser)`.
- **Impacto:** En desarrollo los roles/datos del usuario nunca se rehidratan al recargar la página; en producción un logout rápido puede resucitar datos de usuario en `localStorage`.
- **Fix recomendado:** Eliminar el ref `ran` (usar `AbortController` o re-verificar `useAuthStore.getState().accessToken === initialToken` dentro de `.then(...)` antes de llamar `setUser`), y agregar tests bajo `<StrictMode>` y con logout concurrente en `session-bootstrap.test.tsx`.

#### P1-09 · Fallo transitorio de red o 5xx en `/auth/refresh` destruye la sesión; segundo `401` tras retry queda sin manejo
- **Archivo:línea:** `frontend/src/shared/api/session-refresh.ts:51-86`; `frontend/src/shared/api/client.ts:96-98` (vs `openspec/specs/http-client/spec.md:118`)
- **Problema concreto:**
  1. `catch { return expireOnce() }` (`session-refresh.ts:68-70`) cierra sesión y redirige con recarga dura a `/login` ante **cualquier** error, incluso pérdida momentánea de conexión (`status === 0`) o `502/503`.
  2. Si la petición B (enviada con `access-1`) devuelve `401` milisegundos después de que la petición A ya terminó de rotar a `access-2`, `renew()` dispara un segundo `/auth/refresh` innecesario en vez de comprobar si el token ya rotó.
  3. Si un reintento con `config._retry === true` vuelve a devolver `401` (`client.ts:96-98`), rechaza silenciosamente sin expirar sesión.
- **Impacto:** Deslogueos bruscos por cortes breves de internet, rotaciones redundantes de tokens y sesiones inválidas que no redirigen al login.
- **Fix recomendado:** Llamar `expireOnce()` solo cuando el error de `/auth/refresh` sea `401`/`403` (nunca ante `status === 0` o `5xx`); comparar el token usado en el request fallido contra `getSession().accessToken` antes de invocar `refresh()`; si `_retry === true` devuelve `401`, disparar `expireOnce()`.

#### P1-10 · `PagoResultadoPage` deja el estado del pedido desactualizado (`Pendiente`) cuando el polling pasa a `approved` + polling infinito
- **Archivo:línea:** `frontend/src/pages/pagar/ui/PagoResultadoPage.tsx:24-25,106-110`; `frontend/src/features/payments/model/use-payments.ts:19-49` (vs `openspec/specs/pagos/spec.md:174-179`)
- **Problema concreto:** `usePago(parsedId, { polling: true })` consulta `GET /pagos/:id` cada 3s, pero nunca invalida `usePedidoDetail(parsedId)` ni `['pedidos']` al transicionar de `pending`/`in_process` a `approved`. Además, `usePago` hace polling indefinidamente sin límite de tiempo/intentos y se detiene permanentemente ante un único error transitorio (`queryStatus === 'error'`).
- **Impacto:** El cliente ve `"Pago aprobado"` junto a `"Estado del pedido: Pendiente"` (incumpliendo `pagos/spec.md:174-179`); si un webhook nunca llega, la pestaña dispara peticiones infinitas cada 3s.
- **Fix recomendado:** Detectar la transición a estado terminal en `useEffect` (o callback de query) e invalidar `['pedidos', 'detail', pedidoId]`, `['pedidos', 'list']` y `['productos']`; limitar el polling (ej. máx. 2–3 min con botón "Actualizar estado") y tolerar errores de red transitorios.

#### P1-11 · `OrderConfirmation` muestra `"Ir a pagar"` en pedidos `EFECTIVO`/`TRANSFERENCIA` y `PagarPage` permite re-enviar con pago activo
- **Archivo:línea:** `frontend/src/features/checkout/ui/OrderConfirmation.tsx:64-66,134-137`; `frontend/src/pages/pagar/ui/PagarPage.tsx:75-103` (vs `openspec/specs/pagos/spec.md:38,155,168-170`)
- **Problema concreto:**
  1. `OrderConfirmation` renderiza el botón `"Ir a pagar"` siempre, incluso para `EFECTIVO`/`TRANSFERENCIA` o pedidos rehidratados que ya no están en `PENDIENTE`; al hacer clic redirige a `/pagar/:id`, donde el usuario recibe inmediatamente una pantalla de rechazo.
  2. `PagarPage` verifica `estado_codigo === 'PENDIENTE'` y `forma_pago_codigo === 'MERCADOPAGO'`, pero ignora `data.pago?.mp_status`: si ya existe un intento `pending` o `in_process`, vuelve a montar el Brick de MercadoPago (provocando `409` al enviar).
- **Impacto:** Callejón sin salida en UX post-checkout para efectivo/transferencia y formularios de pago duplicados para intentos en curso.
- **Fix recomendado:** Mostrar `"Ir a pagar"` en `OrderConfirmation` solo si `forma_pago_codigo === 'MERCADOPAGO' && estado_codigo === 'PENDIENTE'` (alinear `pedidos/spec.md:159` con `pagos/spec.md`); en `PagarPage`, si `data.pago?.mp_status` es `pending`/`in_process`, redirigir o enlazar directamente a `/pagar/${data.id}/resultado`.

#### P1-12 · Invalidaciones faltantes de TanStack Query tras mutaciones críticas y colisión de query keys público/gestión
- **Archivo:línea:** `frontend/src/features/checkout/model/use-checkout.ts:91-95`; `frontend/src/features/order-fsm/model/use-order-fsm.ts:23-36`; `frontend/src/features/payments/model/use-payments.ts:56-61`; `frontend/src/features/products/model/use-products.ts:27-59,61-115`; `frontend/src/features/categories/model/use-categories.ts:33-52`; `frontend/src/features/ingredients/model/use-ingredients.ts:47-83`; `frontend/src/features/users-admin/model/use-admin-users.ts:31-44`
- **Problema concreto:**
  - `useCrearPedido` no invalida `['pedidos']`, `['productos']` ni `['admin', 'metricas']` → al ir a `/pedidos`, el pedido recién creado no aparece por hasta 30s (`staleTime`).
  - `useAvanzarEstado` no invalida `['productos']` (stock restaurado al cancelar) ni `['admin', 'metricas']`; `useCrearPago` no invalida `['productos']`.
  - Mutar categorías/ingredientes no invalida `['productos']`; editar el propio usuario en admin no invalida `PROFILE_QUERY_KEY` (`['users', 'me']`, `staleTime` 5 min).
  - `useProducts` y `useManagementProducts` comparten la misma `queryKey` `['productos', 'list', params]` con tipos incompatibles (`PublicProductSummary` vs `ManagementProductSummary`).
- **Impacto:** Datos obsoletos visibles tras operaciones críticas (pedidos ausentes, stock/métricas desfasados, nombres de ingredientes/categorías viejos en productos).
- **Fix recomendado:** Centralizar una fábrica de query keys (`shared/api/query-keys.ts`) separando `['productos', 'public', ...]` de `['productos', 'management', ...]`, y completar las invalidaciones cruzadas en cada mutación.

#### P1-13 · Crashes HTTP 500 por inputs de borde y wildcards `%`/`_` sin escapar en chequeos de unicidad
- **Archivo:línea:** `backend/app/modules/productos/service.py:101,109`; `backend/app/modules/productos/schemas.py:27,57`; `backend/app/modules/metricas/repository.py:55-57`; `backend/app/modules/pedidos/repository.py:56-58`; `backend/app/modules/categorias/repository.py:63`; `backend/app/modules/ingredientes/repository.py:55`
- **Problema concreto:**
  1. `GET /productos?excluir_alergenos=²` pasa `value.isdigit()` (`True` para superíndices Unicode) y explota en `int("²")` → **500 `ValueError`**.
  2. `hasta=9999-12-31` en `/admin/metricas/*` y `GET /pedidos` desborda `hasta + timedelta(days=1)` → **500 `OverflowError`**.
  3. `stock_cantidad`/`cantidad` sin tope `le=2_147_483_647` y path IDs sin cota `INT64` causan **500 `DataError`** de PostgreSQL.
  4. `Categoria.nombre.ilike(nombre)` e `Ingrediente.nombre.ilike(nombre)` tratan `%` y `_` como wildcards SQL (p.ej. crear `"%"` o `"Beb_das"` colisiona falsamente con categorías/ingredientes existentes).
- **Impacto:** Denegación de servicio trivial / errores 500 reproducibles desde query params públicos y falsos conflictos al crear nombres con `%` o `_`.
- **Fix recomendado:** Usar `re.fullmatch(r"[0-9]+", value)` y cota máxima de elementos en `excluir_alergenos`; manejar `hasta == date.max` sin sumar un día (o validar cota razonable); agregar `le=2_147_483_647` en enteros `INT4` y `gt=0, le=9_223_372_036_854_775_807` en IDs `INT8`; reemplazar `.ilike(nombre)` por `func.lower(col) == nombre.lower()`.

#### P1-14 · Condiciones de carrera en categorías (ciclos sin lock + CTE infinita + soft-delete TOCTOU), direcciones y registro duplicado
- **Archivo:línea:** `backend/app/modules/categorias/service.py:147-159,170-179`; `backend/app/modules/categorias/repository.py:78-87,102-111`; `backend/app/modules/productos/repository.py:29-42`; `backend/app/modules/direcciones/service.py:68-75,96-121`; `backend/app/modules/auth/service.py:49-60`; `backend/app/modules/productos/service.py:367-370,413-416,435,448`
- **Problema concreto:**
  - `update_category` valida ciclos sin `FOR UPDATE`; dos movimientos concurrentes (`A->B` y `B->A`) crean un ciclo y las CTEs recursivas (`is_descendant`, `list_tree_rows`, `_category_subtree`) **no tienen guarda anti-ciclo (`NOT c.id = ANY(path)`)**, provocando recursión infinita.
  - `delete_category` comprueba hijos/productos sin bloquear la categoría; una creación concurrente deja subárboles huérfanos invisibles en `list_tree_rows`.
  - `set_principal_address` y `delete_address` en `direcciones/service.py` operan sin lock ni `try/except IntegrityError` (500 en concurrencia); `create_address` falla con `409` si dos primeras direcciones llegan a la vez.
  - `register_user` y `replace_categories`/`replace_ingredients`/`reemplazar_roles` no capturan `IntegrityError` → 500 en carreras.
- **Impacto:** Errores 500 intermitentes bajo concurrencia, pérdida silenciosa de visibilidad de subcategorías y riesgo de DoS en PostgreSQL por CTE infinita.
- **Fix recomendado:** Añadir `NOT c.id = ANY(path)` (o cláusula SQL `CYCLE`) en las 3 CTEs recursivas; usar `SELECT ... FOR UPDATE` en `update_category`, `delete_category` y mutaciones de `direcciones` (bloqueando filas del `usuario_id`); capturar `IntegrityError` y mapear a `ConflictError` en `register_user` y escrituras de tablas pivote.

#### P1-15 · `python -m app.db.seed` ignora variables `ADMIN_*` definidas en `backend/.env`
- **Archivo:línea:** `backend/app/db/seed.py:38-55` (vs `backend/.env.example:21-24` y `openspec/specs/bootstrap-data/spec.md:51`)
- **Problema concreto:** `seed()` llama a `get_settings()` y descarta el resultado; luego `_require_admin_env()` consulta `os.getenv("ADMIN_EMAIL")`, pero `pydantic-settings` lee `.env` sin inyectarlo en `os.environ`.
- **Impacto:** En máquina limpia, seguir `README.md` y configurar `ADMIN_*` en `backend/.env` falla con `Missing required environment variable: ADMIN_EMAIL` a menos que el usuario además exporte las variables en su shell.
- **Fix recomendado:** Leer `settings.ADMIN_EMAIL`, `settings.ADMIN_PASSWORD` y `settings.ADMIN_NOMBRE` directamente desde `settings = get_settings()` (manteniendo la falla explícita sin defaults hardcodeados si alguno está vacío).

#### P1-16 · Métricas contabilizan pedidos `PENDIENTE` impagos como ventas reales, agregan en UTC y la configuración operativa carece de lectura pública y auto-reparación
- **Archivo:línea:** `backend/app/modules/metricas/repository.py:65-69,105`; `frontend/src/features/metrics-dashboard/model/format.ts:30-38`; `backend/app/modules/configuracion/router.py:18-39`; `backend/app/modules/configuracion/service.py:24-31,136`
- **Problema concreto:**
  1. `MetricasRepository._sales_conditions` solo excluye `CANCELADO`, sumando pedidos `PENDIENTE` impagos/abandonados en `total_ventas`, `ventas` y `productos_top` (definido así en `metricas/spec.md:57`, pero distorsiona KPIs financieros reales). Además `DATE_TRUNC` usa `UTC` en vez de zona horaria del negocio (`America/Argentina/Buenos_Aires`), desplazando ventas después de las 21:00 ART al día siguiente (y `defaultDateRange` en frontend hace lo mismo).
  2. `horario_atencion`, `mensaje_sistema` y `zona_entrega` solo existen bajo `GET /admin/configuracion` (`ADMIN`): el storefront de clientes no tiene ningún endpoint público para leerlos ni mostrarlos.
  3. En `configuracion/service.py:136`, si una fila en DB tiene un valor corrupto, `_effective_value` retorna el default y un `PUT` con el valor default no lo detecta como cambio, impidiendo reparar la fila corrupta.
- **Impacto:** Reportes de ingresos inflados por carritos abandonados en estado `PENDIENTE`, cierres diarios corridos por timezone y 3 de 4 parámetros de configuración sin uso observable en el producto.
- **Fix recomendado:** En v2 separar en métricas "ventas confirmadas" (`estado_codigo IN ('CONFIRMADO','EN_PREP','EN_CAMINO','ENTREGADO')`) de "pendientes de cobro" y parametrizar timezone de negocio; exponer `GET /api/v1/configuracion/publica` (solo lectura de las 4 claves operativas no sensibles); comparar contra `row.valor` crudo al detectar cambios en `actualizar_configuracion`.

#### P1-17 · Bugs funcionales y de UX en páginas core (Modal recortado, IDs crudos de exclusiones, truncado de ingredientes, reset prematuro en perfil, fetch inválido en catálogo)
- **Archivo:línea:** `frontend/src/shared/ui/modal/modal.tsx:34,111`; `frontend/src/pages/gestion-productos/ui/GestionProductosPage.tsx:106-113,209,364-451`; `frontend/src/features/cart/ui/CartItemRow.tsx:58-60`; `frontend/src/features/checkout/ui/SummaryStep.tsx:78-82`; `frontend/src/pages/perfil/ui/PerfilPage.tsx:39,133`; `frontend/src/pages/home/ui/HomePage.tsx:122-135`; `frontend/src/pages/admin-configuracion/ui/AdminConfiguracionPage.tsx:30-34`
- **Problema concreto:**
  1. `Modal` bloquea el scroll del `body` sin definir `max-h` ni `overflow-y-auto`: el formulario de 87 líneas de `GestionProductosPage` queda recortado fuera de pantalla impidiendo pulsar "Guardar".
  2. `GestionProductosPage` carga `useIngredients({ skip: 0, limit: 100 })` (truncando silenciosamente más de 100 ingredientes), no deshabilita submit mientras carga el detalle de edición (riesgo de sobrescribir categorías/ingredientes con `[]`), valida `stock_cantidad` en modo edición y pisa cambios sin guardar ante cualquier refetch (mismo problema en `AdminConfiguracionPage:30-34`).
  3. `CartItemRow` y `SummaryStep` muestran IDs numéricos crudos (`"Exclusiones: 1, 4"`) en lugar de nombres de ingredientes.
  4. `PerfilPage:39,133` cambia `key={passwordSuccess ? 'reset' : 'active'}` antes de que resuelva `mutateAsync` en un segundo cambio de contraseña, desmontando y borrando el formulario en pleno envío.
  5. `HomePage:122-135` detecta `hasInvalidRange` (`precioMin > precioMax`), pero sigue llamando `useProducts(...)` sin `enabled: !hasInvalidRange`, disparando `400` innecesarios.
- **Impacto:** Flujos de gestión de productos, carrito/checkout, cambio de contraseña y filtrado de catálogo con fallas visibles para el usuario final.
- **Fix recomendado:** Agregar `max-h-[90vh] overflow-y-auto` y prop `size` a `Modal`; guardar `exclusiones: Array<{ id: number; nombre: string }>` (o resolver nombres en carrito/checkout); usar contador monotónico `passwordFormVersion` incrementado solo en `onSuccess`; agregar `enabled: !hasInvalidRange` en `HomePage` y `GestionPedidosPage`; corregir hidratación de formularios de edición para no pisar `dirty` state ni enviar antes de `isSuccess`.

#### P1-18 · Endurecimiento HTTP faltante en backend y frontend (CORS permisivo, Swagger sin toggle de entorno, sin headers de seguridad/CSP, `safeRedirectPath` débil)
- **Archivo:línea:** `backend/app/main.py:59-76`; `frontend/index.html:1-12`; `frontend/src/shared/config/env.ts:34`; `frontend/src/shared/lib/redirect.ts:8-28`
- **Problema concreto:**
  1. `CORSMiddleware` (`main.py:70-76`) configura `allow_methods=["*"]` y `allow_headers=["*"]`.
  2. `/docs`, `/redoc` y `/openapi.json` están siempre públicos sin variable `ENVIRONMENT`/`ENABLE_DOCS` para desactivarlos en producción.
  3. No hay middleware de cabeceras de seguridad (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security`, `Content-Security-Policy`).
  4. `safeRedirectPath` (`redirect.ts:8-24`) permite `/\evil.com` (normalizable por navegadores a URL externa) y `/login/`, y `postAuthPath` no verifica si el rol tiene permiso para la ruta `from` (p.ej. `CLIENT` redirigido a `/admin/usuarios` aterriza en `403`).
- **Impacto:** Superficie innecesaria expuesta en producción y menor defensa en profundidad contra clickjacking, MIME sniffing, XSS y open redirects.
- **Fix recomendado:** Restringir `allow_methods` y `allow_headers` explícitamente; condicionar `/docs`/`/redoc`/`/openapi.json` a `ENVIRONMENT != "production"`; agregar middleware de security headers + CSP; endurecer `safeRedirectPath` rechazando `\` y caracteres de control y validando `new URL(from, origin).origin === origin`.

#### P1-19 · Manejo inconsistente de errores HTTP/UX en cliente y falta de `ErrorBoundary` global + cancelación cliente
- **Archivo:línea:** `frontend/src/shared/api/error-toast.ts:7-33`; `frontend/src/shared/api/problems.ts:121-128`; `frontend/src/shared/api/error-messages.ts:59-67`; `frontend/src/features/system-config/model/errors.ts:12,33`; `frontend/src/app/providers/app-providers.tsx:18-31`; `frontend/src/app/router.tsx:103-131`; `frontend/src/pages/pedidos/ui/PedidoDetallePage.tsx`
- **Problema concreto:**
  1. Ante `POST /auth/login` con `403 Cuenta desactivada`, `client.ts:84` dispara el toast global `"No tenés permisos para esta acción"` contradiciendo el banner del formulario; análogamente, cada `404` manejado inline (`PagoResultadoPage`, `ProductoDetallePage`) dispara un toast redundante.
  2. Cancelaciones de Axios (`ERR_CANCELED`) se clasifican como `status: 0` (error de red con toast) en `problems.ts:121-128`.
  3. `502`/`503` (MercadoPago caído/sin configurar) colapsan en el genérico `"Error interno..."`, y los `409` muestran `detail` crudo en inglés del backend.
  4. `mapConfigError` (`system-config/model/errors.ts:12`) usa `/^items\.(\d+)\.(clave|valor)$/` sin quitar el prefijo `body.` que emite `handlers.py:41-54`.
  5. No existe ningún React `ErrorBoundary` ni `errorElement` en `router.tsx`: cualquier excepción en render deja pantalla blanca.
  6. El backend permite que `CLIENT` cancele su pedido `PENDIENTE` (`pedido-fsm/spec.md:82`), pero `PedidoDetallePage` no ofrece acción de cancelación al cliente.
- **Impacto:** Mensajes contradictorios o en inglés en la UI, pantalla blanca ante errores inesperados de render y clientes incapaces de cancelar un pedido pendiente desde la interfaz.
- **Fix recomendado:** Soportar `skipErrorToast?: boolean` en `RetryableConfig` (y activar por defecto en `/auth/login`, `/auth/logout` y lookups 404 manejados inline); ignorar `axios.isCancel(error)` en `toApiError`/`toastError`; diferenciar códigos `502`/`503` y traducir errores de negocio por `type`/código estable; soportar prefijo `body.` en `mapConfigError`; envolver la app y rutas con `ErrorBoundary`/`errorElement`; evaluar añadir botón "Cancelar pedido" (solo `PENDIENTE`) en `PedidoDetallePage`.

---

### `P2 - Medio (Arquitectura / Performance / Deuda técnica / Tests)`

#### P2-01 · Event loop bloqueado por `bcrypt` síncrono, doble `UnitOfWork` (con `COMMIT` en lecturas) por request y falta de `lifespan`/pool tuning
- **Archivo:línea:** `backend/app/core/security.py:17-27`; `backend/app/core/uow.py:77-86`; `backend/app/shared/dependencies.py:41-50`; `backend/app/core/database.py:13-17`; `backend/app/main.py:57-83`
- **Problema concreto:** `bcrypt.hashpw`/`checkpw` (12 rondas ≈ 250ms CPU) corre síncronamente en el event loop `async`. Cada request autenticado abre **2 `UnitOfWork` separados** (uno en `get_current_user` que hace 2 `SELECT` + `COMMIT`, y otro en el router que hace `COMMIT` incluso en `GET` de solo lectura). `create_async_engine` no define `pool_size`/`max_overflow`/`pool_recycle`/`timeout`, `main.py` no tiene `lifespan` para `await engine.dispose()`, y `/health` no verifica conectividad a PostgreSQL.
- **Impacto:** Bajo concurrencia, 4 logins simultáneos congelan toda la API ~1 segundo; duplicación de conexiones y commits innecesarios en lecturas; cierres sucios del pool y healthcheck engañoso si cae la DB.
- **Fix recomendado:** Ejecutar `hash_password`/`verify_password` con `await asyncio.to_thread(...)`; introducir `ReadOnlySession` (o `UnitOfWork(readonly=True)` que no haga `commit()`) y compartir la sesión/contexto por request vía FastAPI `Depends`; hacer un `JOIN` único para usuario+roles en `get_current_user`; configurar pool + `lifespan` y check `SELECT 1` en `/health/ready`.

#### P2-02 · Consultas N+1 y agregaciones redundantes en backend
- **Archivo:línea:** `backend/app/modules/pedidos/service.py:374-375`; `backend/app/modules/productos/service.py:191-199,221-238`; `backend/app/modules/productos/repository.py:125-131`; `backend/app/modules/configuracion/service.py:52-54,132-141`; `backend/app/modules/admin/service.py:94,109,117`; `backend/app/modules/metricas/service.py:56-65`
- **Problema concreto:**
  - `_serializar_historial` consulta `uow.usuarios.get_by_id` en bucle por cada actor distinto.
  - `_validate_category_entries` y `_validate_ingredient_entries` ejecutan un `SELECT` por cada categoría/ingrediente al crear/editar un producto.
  - `list_catalog` ejecuta dos veces la CTE recursiva de categorías (en `count()` y en el `SELECT` paginado), y `configuracion` hace N+1 en `_resolve_actor_name` más doble `list_all()`.
  - `admin/service.py` consulta `roles_de_usuario` dos veces en `cambiar_estado` (donde los roles no cambian) y una vez innecesaria tras `reemplazar_roles`.
  - `obtener_resumen` corre 5 queries secuenciales escaneando `pedidos` 3 veces; endpoints de métricas admiten rangos ilimitados sin caché ni límite.
- **Impacto:** Latencia multiplicada innecesariamente en endpoints de catálogo, pedidos y dashboard admin al crecer el volumen de datos.
- **Fix recomendado:** Reemplazar bucles por batch `WHERE id IN (...)`; usar `COUNT(*) OVER()` (window function) en `list_catalog` para ejecutar la CTE una sola vez; reutilizar resultados en `obtener_resumen` y `admin/service.py`.

#### P2-03 · Índices faltantes en PostgreSQL, desajuste `ARRAY(Integer)` vs `BigInteger`, drift SQLModel ↔ Alembic y paginación sin `ORDER BY`
- **Archivo:línea:** `backend/alembic/versions/e5f6a7b8c9d0_create_pedidos_tables.py:54-63,75,122-134`; `2d35ff30917f_create_identity_tables.py:42-79`; `a1b2c3d4e5f6_create_categorias_table.py:40-46`; `b2c3d4e5f6a7_create_ingredientes_table.py:31-37`; `c3d4e5f6a7b8_create_productos_tables.py:21-39`; `d4e5f6a7b8c9_create_direcciones_table.py:42-48`; `backend/alembic/env.py:34,42`; `backend/app/shared/repositories/base.py:55-70`
- **Problema concreto:**
  - **Desajuste de tipo:** `detalles_pedido.personalizacion` es `ARRAY(Integer)` (INT4) mientras `ingredientes.id` es `BigInteger` (INT8).
  - **Drift SQLModel ↔ Alembic:** los índices parciales `uq_categorias_nombre_padre_activa`, `uq_ingredientes_nombre_activo` y `uq_direcciones_principal_por_usuario` no están declarados en `__table_args__` de los modelos (un futuro `alembic revision --autogenerate` propondrá borrarlos), `Ingrediente.es_alergeno` omite `server_default`, y `alembic/env.py` no activa `compare_server_default=True`.
  - **Índices faltantes:** FKs sin índice en `pedidos.direccion_id` (`ON DELETE SET NULL` escanea toda la tabla `pedidos` al borrar una dirección), `historial_estados_pedido.usuario_id`, `usuarios_roles.rol_codigo` y `asignado_por_id`; faltan índices compuestos `(usuario_id, created_at DESC)` y `(estado_codigo, created_at)` en `pedidos`, `(created_at)`/`(deleted_at)` en `usuarios`, `(usuario_id, revoked_at)`/`expires_at` en `refresh_tokens`, `pg_trgm` GIN para búsquedas `ILIKE '%...%'` en `productos.nombre` y `usuarios`, y triggers DB para `updated_at`.
  - `BaseRepository.paginate()` (`shared/repositories/base.py:55-70`) aplica `OFFSET`/`LIMIT` sin `ORDER BY` (orden no determinista en PostgreSQL).
- **Impacto:** Escaneos secuenciales al escalar, riesgo de pérdida accidental de constraints únicos en futuras migraciones autogeneradas y paginación inestable si se usa `BaseRepository.paginate`.
- **Fix recomendado:** Crear una migración de endurecimiento v2 con los índices faltantes y cambio a `ARRAY(BigInteger)`, sincronizar `__table_args__` en los modelos + `compare_server_default=True` + test `alembic check` en CI, y agregar `order_by` obligatorio en `BaseRepository.paginate()`.

#### P2-04 · Inconsistencias arquitectónicas en backend (bypass de `UoW`, código triplicado, tipado mixto `dict`/Pydantic y `Decimal` → `float`)
- **Archivo:línea:** `backend/app/core/uow.py:63-68`; `backend/app/modules/{categorias,ingredientes,productos,direcciones}/service.py`; `backend/app/modules/{usuarios,refreshtokens,categorias}/model.py:10-24`; `backend/app/modules/{productos,pedidos,admin}/repository.py`; `backend/app/modules/productos/schemas.py:93-95`; `backend/app/modules/pedidos/schemas.py:17-18`; `backend/app/modules/productos/router.py:48,84`
- **Problema concreto:**
  - `uow.categorias` y `uow.ingredientes` se instancian como `BaseRepository` genérico en `uow.py:63-64`, y 4 servicios (`categorias`, `ingredientes`, `productos`, `direcciones`) ignoran los atributos de `uow` e instancian `XxxRepository(uow.session)` manualmente.
  - `TimestampMixin` y `utc_now()` están copiados 3 veces; `escape_like_term` 3 veces; la sanitización corre doble en `categorias`/`ingredientes`/`productos`.
  - 4 módulos devuelven `dict` sin tipar desde servicios mientras los otros 4 devuelven schemas Pydantic; `productos/router.py:48,84` depende del orden frágil de `Union[Public*, Management*]` y de `extra="forbid"` para no recortar `stock_cantidad`.
  - Todos los campos monetarios `Decimal` se serializan como `float` JSON (`productos/schemas.py:95`, `pedidos/schemas.py:18`, `pagos/schemas.py:16`, `metricas/schemas.py:28`), perdiendo precisión exacta en totales grandes.
- **Impacto:** Mantenimiento duplicado, riesgo de regresiones silenciosas al refactorizar schemas y discrepancias de redondeo monetario.
- **Fix recomendado:** Extraer `app/shared/models.py` (`TimestampMixin`, `utc_now`) y `app/shared/sql.py` (`escape_like_term`); registrar todos los repositorios especializados en `UnitOfWork`; unificar retornos tipados en servicios; separar endpoints/modelos de respuesta público vs gestión en `/productos` (ver `P1-05`).

#### P2-05 · Cero code splitting en frontend, falta de `AbortSignal` y peticiones redundantes/doble-fetch
- **Archivo:línea:** `frontend/src/app/router.tsx:6-25`; `frontend/src/pages/gestion-pedidos/ui/GestionPedidosPage.tsx:43-45,61-63`; `frontend/src/pages/admin-metricas/ui/AdminMetricasPage.tsx:36-47`; `frontend/src/pages/home/ui/HomePage.tsx:21-23,105-107,134`; `frontend/src/pages/gestion-productos/ui/GestionProductosPage.tsx:65-67,95-99`; `frontend/src/pages/admin-usuarios/ui/AdminUsuariosPage.tsx:37-39`; `frontend/src/shared/api/*.ts`
- **Problema concreto:**
  - Todas las 22 páginas se importan estáticamente en `router.tsx`, forzando a cualquier visitante anónimo a descargar `recharts`, `@mercadopago/sdk-react` y todo el panel admin en el bundle inicial.
  - `GestionPedidosPage:62-63` dispara `GET /pedidos/{id}/historial` pese a que `GET /pedidos/{id}` ya trae `historial`; `AdminMetricasPage:36-47` dispara `GET /pedidos-por-estado` pese a que `GET /resumen` ya lo devuelve.
  - 4 páginas paginadas resetean `skip` dentro de `useEffect`, generando **2 requests** cada vez que cambia un filtro estando en página > 1.
  - Ninguna función de `shared/api/*.ts` propaga `AbortSignal` de TanStack Query; `HomePage:134` no ordena `excludedAllergens` fragmentando la caché (`"1,2"` vs `"2,1"`); `HomePage` y `GestionProductosPage` recrean `new Intl.NumberFormat(...)` en cada fila en vez de usar el singleton `formatPrice`.
- **Impacto:** Tiempo de carga inicial inflado y tráfico duplicado al backend.
- **Fix recomendado:** Aplicar `React.lazy` + `<Suspense>` por ruta en `router.tsx` (al menos para vistas `admin-*`, `gestion-*`, `checkout`, `pagar`); eliminar llamadas duplicadas (`useOrderHistory` en `GestionPedidosPage`, `useMetricasPedidosPorEstado` en `AdminMetricasPage`); resetear `skip` en los handlers de filtro (no en `useEffect`); propagar `signal` en `shared/api/*` y ordenar IDs de alérgenos.

#### P2-06 · Alto acoplamiento lógica↔UI en 9 páginas y 6 componentes clave (preparación para Stitch)
- **Archivo:línea:** `GestionProductosPage.tsx` (465 LOC, 7 hooks), `CheckoutPage.tsx:27-206`, `HomePage.tsx:93-156`, `GestionPedidosPage.tsx:25-69`, `AdminUsuariosPage.tsx:25-104`, `DireccionesPage.tsx:20-33,86-190`, `CategoriasPage.tsx:17-110`, `IngredientesPage.tsx:26-115`, `GestionStockPage.tsx:19-88`, `AdminConfiguracionPage.tsx:22-73`; componentes `AppShell.tsx:38-47,106`, `CartDrawer.tsx:9-10`, `CartSummary.tsx:13-16`, `AddToCartControl.tsx:13-54`, `AddressStep.tsx:21-35`, `OrderStateActions.tsx:36-104`, `CardPaymentPanel.tsx:23-64`
- **Problema concreto:** La mayoría de las páginas mezclan en un mismo componente JSX el fetching (3 a 7 hooks React Query), debounce manual, selectores de Zustand, validación imperativa, máquinas de estado de modales/wizards, `sessionStorage`, mapeo de errores y formateo. Asimismo, varios componentes UI (`AppShell`, `CartDrawer`, `CartSummary`, `AddToCartControl`, `AddressStep`, `OrderConfirmation`, `OrderStateActions`, `CardPaymentPanel`) se conectan directamente a stores, queries o `useNavigate`.
- **Impacto:** Reemplazar la vista JSX por los nuevos diseños de Stitch sin extraer controladores headless implicaría reescribir reglas de negocio, arriesgando regresiones y rompiendo tests.
- **Fix recomendado:** Extraer hooks headless (`use*Controller`) antes de enchufar Stitch (detalle completo y mapa de acoplamiento en el Bloque 2 del Roadmap).

#### P2-07 · Sistema de diseño v1 desalineado con Stitch (0 tokens semánticos, 422 clases `slate-*`, dark mode roto y 5 primitivos insuficientes)
- **Archivo:línea:** `frontend/src/app/styles/index.css:1-23`; `frontend/src/shared/ui/index.ts:1-10`; `frontend/src/shared/stores/ui-store.ts:50-59`; `frontend/src/app/providers/theme-sync.tsx:5-13`; `frontend/src/features/metrics-dashboard/ui/{OrderStatusChart,SalesEvolutionChart,TopProductsChart}.tsx`
- **Problema concreto:**
  - `index.css` solo define `--color-brand-50..950` (naranja `#f97316`, distinto del Terracotta `#C23E19` y superficies cálidas `#F9F8F6`/`#FFFFFF` de Stitch) y fuente de sistema (vs `Plus Jakarta Sans`, `Spline Sans`, `Spline Sans Mono`).
  - Se detectaron **422 ocurrencias de `slate-*`**, 67 de `white`, 65 de `red-*`, paleta de éxito partida (`emerald-*` vs `green-*`), y colores hex hardcodeados en Recharts.
  - `uiStore` + `ThemeSync` aplican `.dark` al `<html>` según el SO, pero existen **0 clases `dark:`** en todo el proyecto y ningún botón para cambiar tema.
  - `shared/ui` solo provee 5 primitivos (`Button`, `Input`, `Modal`, `Skeleton`, `Toast`) y no hay librería de íconos (se usan caracteres Unicode `×`, `−`, `⚠`, `←`), causando 8 `<select>`, 3 `<textarea>` y 7 paginadores hand-rolled con estilos divergentes y 6 anchos `max-w-*` distintos.
- **Impacto:** Imposible aplicar el Design System de Stitch de forma coherente sin migrar primero a tokens semánticos y completar el kit base de primitivos UI.
- **Fix recomendado:** Definir en `index.css` los tokens semánticos del `Food Store — Unified Design System` de Stitch, cargar `Plus Jakarta Sans`/`Spline Sans`/`Spline Sans Mono` + `lucide-react` (o Material Symbols como en Stitch), completar primitivos (`Select`, `Textarea`, `Checkbox`, `Badge`, `Alert`, `Card`, `Drawer`, `Pagination`, `EmptyState`, `ConfirmDialog`, `Table`, `PageContainer`) y decidir explícitamente si v2 será light-only (eliminando `.dark` huérfano) o si se estiliza el tema oscuro.

#### P2-08 · Brechas de accesibilidad y responsive en shell, drawer y tablas
- **Archivo:línea:** `frontend/src/features/cart/ui/CartDrawer.tsx:12-66`; `frontend/src/widgets/app-shell/ui/SidebarNav.tsx:26-38`; `frontend/src/pages/direcciones/ui/DireccionesPage.tsx:183`; `frontend/src/shared/ui/toast/toast.tsx:32-45`; `frontend/src/shared/ui/input/input.tsx:41-45`; `frontend/src/pages/gestion-productos/ui/GestionProductosPage.tsx:306-310`; `frontend/src/pages/gestion-stock/ui/GestionStockPage.tsx:121-124`
- **Problema concreto:**
  - `CartDrawer` declara `role="dialog"` y `aria-modal="true"`, pero **carece de focus trap, foco inicial, restauración de foco y bloqueo de scroll del body**.
  - `SidebarNav` coloca los 13 enlaces de `ADMIN` en una sola fila horizontal sin `flex-wrap`, generando overflow entre `768px` y `1200px`.
  - `DireccionesPage:183` usa `window.confirm(...)` bloqueante en vez de `<Modal>` accesible.
  - `Toast` usa `role="status"`/`aria-live="polite"` incluso para errores y no pausa el auto-cierre al hacer hover/focus; `Input` no anuncia errores dinámicos con `role="alert"`; tablas de productos/stock omiten `scope="col"` y varios controles omiten `focus-visible:ring-*`.
- **Impacto:** Barreras de navegación por teclado/lector de pantalla y quiebres de layout en pantallas tablet/laptop para `ADMIN`.
- **Fix recomendado:** Construir primitivo accesible `Drawer` (compartiendo lógica de focus trap/scroll lock con `Modal`), adoptar el layout sidebar izquierdo fijo de 240px de Stitch para Operaciones/Admin y topbar de 64px para Cliente, reemplazar `window.confirm` por `ConfirmDialog` y corregir atributos ARIA en `Toast`/`Input`/tablas.

#### P2-09 · Violaciones de fronteras FSD y duplicación masiva de helpers en frontend
- **Archivo:línea:** `frontend/src/features/checkout/ui/AddressStep.tsx:4` (cross-feature import); `frontend/src/pages/direcciones/ui/DireccionesPage.tsx:6-13` (bypass de public API); `frontend/src/features/auth/model/{use-login,use-register}.ts:6` (model importa de `ui/`); `frontend/src/features/*/model/errors.ts` (7 copias de `normalizeFieldName`); `frontend/src/features/auth/model/validation.ts` ≡ `profile/model/validation.ts`; `frontend/src/features/auth/ui/field-error.ts` ≡ `profile/ui/field-error.ts`; `frontend/src/entities/.gitkeep` (capa vacía)
- **Problema concreto:** Hay imports entre slices hermanos de `features/`, imports profundos que saltean `index.ts`, dependencias inversas `model → ui`, 7 implementaciones duplicadas de `normalizeFieldName`, 4 copias de `formatAddress`, 4 copias de formateo de fechas, 4 debounces manuales, 3 copias de `flattenCategoryOptions` y 3 copias de `formatPrice`.
- **Impacto:** Cambios simples (como ajustar el formato de moneda al estándar Stitch `$8.400` o unificar manejo de errores) requieren editar entre 3 y 7 archivos con alto riesgo de inconsistencia.
- **Fix recomendado:** Consolidar utilidades puras en `shared/lib/` (`useDebouncedValue`, `formatAddress`, `formatDateTime`, `normalizeFieldName`, `firstError`, `parsePositiveIntId`, `validation`), corregir los imports FSD y reforzar `structure.test.ts` (o agregar ESLint con `eslint-plugin-boundaries`/`@feature-sliced/eslint-config`).

#### P2-10 · Tipado débil puntual en frontend, `NaN`/`Infinity` en `cart-store` y efectos secundarios en `CardPaymentPanel`
- **Archivo:línea:** `frontend/src/pages/home/ui/HomePage.tsx:27,116`; `frontend/src/pages/gestion-productos/ui/GestionProductosPage.tsx:69,123`; `frontend/src/shared/stores/cart-store.ts:106-110,149-154`; `frontend/src/features/payments/ui/CardPaymentPanel.tsx:29-35,96-102`; `frontend/src/features/order-visibility/model/use-orders.ts:32`; `frontend/src/features/payments/model/use-payments.ts:40`; `frontend/src/features/order-fsm/model/use-order-fsm.ts:18`
- **Problema concreto:**
  - `HomePage` y `GestionProductosPage` contienen casts `as any` / `any[]` para aplanar categorías; 3 hooks usan `id as number` en `queryFn` en vez de `skipToken` de TanStack Query v5.
  - `cart-store.ts` usa `Math.trunc(cantidad) <= 0`, que devuelve `false` para `NaN` e `Infinity`, corrompiendo `totalItems()` y `totalPrice()`.
  - `CardPaymentPanel` invoca `initMercadoPago()` dentro de `useMemo` (efecto secundario durante render, ejecutado 2 veces en `StrictMode`) y pasa `initialization={{ amount: monto }}` sin memoizar al Brick.
- **Impacto:** Corrupción silenciosa del carrito ante valores no finitos y re-inicializaciones innecesarias del iframe de pago de MercadoPago.
- **Fix recomendado:** Reemplazar `any` por `CategoryTreeNode[]`; usar `skipToken`; validar `if (!Number.isFinite(cantidad) || delta <= 0) return` en `cart-store`; mover `initMercadoPago` a un inicializador idempotente en `useEffect`/módulo y memoizar `initialization`.

#### P2-11 · Huecos críticos en la suite de tests backend
- **Archivo:línea:** `backend/tests/modules/auth/test_auth_deactivated.py`; `backend/tests/modules/auth/test_auth_session.py:57-77`; `backend/tests/modules/users/test_users_routes.py:135-150`; `backend/tests/modules/pagos/test_pagos_webhook.py`; `backend/tests/modules/admin/test_admin_users_guards.py:163-199`; `backend/tests/test_migrations.py:164,177`; `backend/tests/modules/metricas/test_metricas_routes.py:84-97`
- **Problema concreto:** Pese al 88.61% de cobertura de líneas, **flujos de seguridad críticos no están protegidos**:
  - No existe test de acceso con JWT vigente tras desactivar cuenta (`test_auth_deactivated.py` solo prueba `/login`).
  - No se afirma `COUNT(*) == 1` de refresh tokens activos tras rotar (ocultó `P0-02`), ni revocación de tokens al cambiar contraseña (ocultó `P0-03`).
  - `test_pagos_webhook.py` usa siempre `FakeMercadoPagoGateway` con montos coincidentes y estados ya normalizados; nunca prueba discrepancia de `monto`, downgrade de estado, timeout en `crear_orden` ni conflictos de stock tras aprobación.
  - `test_admin_users_guards.py:163-199` corre `asyncio.gather` sin barrera real de sincronización; `categorias`/`ingredientes`/`direcciones`/`users` omiten tests de RBAC/401 en varios verbos de mutación (`PUT`/`DELETE`/`PATCH`).
  - `test_migrations.py:177` solo prueba `downgrade -1` (nunca `downgrade base` ni `alembic check`), y `test_metricas_routes.py:84-97` hardcodea `assert heads == ["a7b8c9d0e1f2 (head)"]`, que se romperá al agregar cualquier migración en v2.
- **Impacto:** Falsa sensación de seguridad por cobertura alta de líneas mientras regresiones `P0`/`P1` pasan en verde.
- **Fix recomendado:** Añadir tests de regresión específicos por cada `P0`/`P1` del Bloque 1, reemplazar el assert hardcodeado de `a7b8c9d0e1f2` por una verificación de cabeza única (`len(heads) == 1`), probar `downgrade base → upgrade head` y ejecutar `alembic check`.

#### P2-12 · Huecos críticos en la suite de tests frontend y lentitud de ejecución (115s)
- **Archivo:línea:** `frontend/src/shared/api/session-refresh.test.ts:207-239`; `frontend/src/app/providers/session-bootstrap.test.tsx:47-117`; `frontend/src/pages/pagar/ui/PagoResultadoPage.test.tsx:106`; `frontend/src/features/payments/ui/CardPaymentPanel.test.tsx:16-37`; `frontend/src/pages/checkout/ui/CheckoutPage.test.tsx:276,305`; `frontend/src/app/structure.test.ts:1-14`; `frontend/vitest.config.ts:13-18`
- **Problema concreto:**
  - **0 tests E2E** (Playwright) de extremo a extremo contra el backend real.
  - Casi todos los tests de páginas/features hacen `vi.mock('@/shared/api')`, salteando los interceptores de Axios/ProblemDetails/toasts (sin MSW).
  - `session-refresh.test.ts:207-239` afirma como válido el bug cross-user replay (`P0-08`); `PagoResultadoPage.test.tsx:106` mockea el pedido ya en `CONFIRMADO` desde `beforeEach`, ocultando `P1-10`; `SessionBootstrap` no se testea bajo `<StrictMode>` ni logout concurrente (`P1-08`).
  - No existen tests unitarios para `addresses/model`, `categories/model`, `ingredients/model`, `profile/model` ni `shared/api/{addresses,categorias,ingredientes,users}.ts`; `structure.test.ts` solo prueba 2 imports triviales.
  - Vitest tarda **115.6s** porque crea `jsdom` 111 veces (60% del tiempo total).
- **Impacto:** Bugs reales de integración entre capas HTTP/estado/UI escapan a los 765 tests unitarios, y el ciclo de feedback local es lento.
- **Fix recomendado:** Incorporar tests E2E con Playwright para los 5 flujos críticos (auth+refresh, catálogo+carrito, checkout+confirmación, pago sandbox/mocked webhook, FSM+admin); usar MSW en tests clave de integración; corregir los tests que codifican bugs; evaluar `pool: 'vmThreads'` en `vitest.config.ts` para reducir drásticamente el tiempo de ejecución.

#### P2-13 · Inconsistencias menores de contrato y falta de linting/formatting en frontend
- **Archivo:línea:** `backend/app/modules/categorias/service.py:109,131,161`; `backend/app/modules/direcciones/repository.py:40-48`; `frontend/src/features/users-admin/model/errors.ts:51-57`; `frontend/src/features/categories/model/errors.ts:23`; `frontend/package.json:9-16`
- **Problema concreto:**
  - `categorias/service.py` devuelve `400` en pre-check de nombre duplicado (`:109`) pero `409` en `IntegrityError` (`:131,161`), mientras `ingredientes` devuelve siempre `409`.
  - `direcciones/repository.py:40-48` (`clear_principal_for_user`) no actualiza `updated_at`, sesgando el orden de `list_for_user` y `get_replacement_default`.
  - `users-admin/model/errors.ts:51-57` parsea texto en inglés (`error.detail === 'Email already registered'`, `.includes('ADMIN')`) en lugar de `error.type` o códigos de error estables; `categories/model/errors.ts:23` descarta errores del campo `padre_id`.
  - `frontend/package.json` carece de ESLint/Biome y Prettier (y `backend/` carece de configuración `ruff`/`mypy`).
- **Impacto:** Fragilidad ante cambios de copy del backend, comportamiento errático en selección de dirección de respaldo y deriva de estilo/calidad al sumar vistas Stitch.
- **Fix recomendado:** Estandarizar `409` con `type_slug` específicos (`urn:foodstore:error:duplicate-email`, `last-admin`, `duplicate-category`), añadir `updated_at=func.now()` en `clear_principal_for_user`, mapear `padre_id` en `mapCategoryError`, y añadir Biome/ESLint + Ruff en v2.

#### P2-14 · Brecha estructural entre las 19 rutas de v1 y las 12 pantallas diseñadas en Stitch
- **Archivo:línea:** `frontend/src/app/router.tsx:103-131` vs Proyecto Stitch `Food Store Management System` (`projects/3499595315412857673`)
- **Problema concreto:** Al contrastar las 19 rutas implementadas en v1 con las 12 pantallas ya diseñadas en Stitch:
  - **3 pantallas Stitch unifican rutas separadas en v1:** `1. Login / Register` (`/login` + `/register`), `3. Mi Carrito & Checkout` (`/carrito` + `/checkout`), `5. Mis Direcciones & Perfil` (`/direcciones` + `/perfil`).
  - **2 pantallas Stitch cambian el paradigma de interacción:** `2. Catálogo (Cliente)` incorpora botón rápido `"+ Agregar"` directo en cards (v1 solo tiene `"Ver detalle"` en `HomePage.tsx:60-65`) y `10. Panel de Pedidos (Cocina/Despacho)` propone un tablero Kanban (v1 usa tabla paginada + detalle inferior en `GestionPedidosPage.tsx`).
  - **Rutas v1 sin pantalla dedicada en Stitch todavía:** Producto Detalle (`/productos/:id`), Pedido Detalle (`/pedidos/:pedidoId`), Pagar y Resultado (`/pagar/:pedidoId`, `/pagar/:pedidoId/resultado`), Administración: Configuración (`/admin/configuracion`), y páginas de error (`403`, `404`).
- **Impacto:** Si no se acuerda antes la estrategia de rutas (mantener URLs existentes como aliases/tabs o diseñar las 4 vistas faltantes con el mismo Design System), la integración de Stitch generará inconsistencias visuales y rotura de deep links/tests de navegación.
- **Fix recomendado:** Conservar todas las URLs de v1 en `router.tsx` (las vistas unificadas pueden compartir un layout con tabs sincronizados a la ruta `/login`↔`/register`, `/perfil`↔`/direcciones`, `/carrito`→`/checkout`), y generar/maquetar las 4 vistas faltantes (`ProductoDetalle`, `PedidoDetalle`, `Pagar`/`PagoResultado`, `AdminConfiguracion` + `403`/`404`) usando exactamente los tokens y sticker sheets del `Food Store — Unified Design System`.

---

### `P3 - Bajo (Mejoras deseables / Limpieza)`

#### P3-01 · Código muerto y dependencias sin uso en frontend
- **Archivo:línea:** `frontend/src/shared/stores/payment-store.ts:1-47`; `frontend/src/app/router.tsx:23,67-73,82-101`; `frontend/src/pages/placeholder/`; `frontend/package.json:18`; `frontend/src/shared/stores/auth-store.ts:22,81,85`; `frontend/src/features/cart/model/use-cart.ts:23`; `frontend/src/features/checkout/model/use-checkout.ts:26`; `frontend/src/features/order-fsm/model/fsm.ts:26,59`; `frontend/src/features/payments/model/payment-status.ts:17`; `frontend/src/features/products/model/use-products.ts:95,106`
- **Problema concreto:** `usePaymentStore` solo escribe `startCheckout` en `OrderConfirmation.tsx:51` y jamás se lee en producción; `router.tsx:85-101` registra una ruta `/` duplicada con `PlaceholderPage` sombreada por la ruta pública `:107`; `@mercadopago/sdk-js` en `package.json:18` no se importa en ningún archivo; varios helpers/hooks (`useIsAuthenticated`, `useHasRole`, `lineActions`, `MERCADOPAGO_CODE`, `useReplaceProductCategories/Ingredients`, `isLoading` siempre `false`) no tienen consumidores fuera de tests.
- **Impacto:** Ruido cognitivo, bundle/dependencias sobrantes y confusión al refactorizar para v2.
- **Fix recomendado:** Eliminar `payment-store.ts`, `pages/placeholder/`, la ruta `/` duplicada en `roleRouteGroups()`, `@mercadopago/sdk-js` y exports muertos (actualizando `client-state` spec si corresponde).

#### P3-02 · Código muerto, ramas inalcanzables e imports/parámetros sin uso en backend
- **Archivo:línea:** `backend/app/main.py:6`; `backend/app/shared/errors.py:3`; `backend/app/shared/handlers.py:47-51`; `backend/app/shared/sanitize.py:3`; `backend/app/shared/pagination.py:5`; `backend/app/shared/schemas.py:3,9`; `backend/app/modules/categorias/service.py:31-37,58-60`; `backend/app/modules/categorias/repository.py:18-25`; `backend/app/modules/direcciones/model.py:5`; `backend/app/modules/pagos/service.py:112`; `backend/app/modules/admin/service.py:102`; `backend/app/modules/configuracion/catalog.py:25,55`
- **Problema concreto:** Imports no usados (`RateLimitExceeded`, `dataclass`/`field`, `re`, `Field`, `DateTime`/`func`), `if/else` idéntico en `_loc_to_field`, funciones muertas (`_category_to_node`, `list_active_children`), variable sin usar (`external_reference` en `pagos/service.py:112`), parámetro `actor` ignorado en `cambiar_estado` y `descripcion` de catálogo nunca expuesta en la API.
- **Impacto:** Menor legibilidad y warnings de linters estáticos.
- **Fix recomendado:** Limpiar con `ruff check --select F,I,UP` en el Bloque 4 y exponer `descripcion` en `ConfiguracionItemRead` si aporta contexto a la UI de configuración.

#### P3-03 · Crecimiento ilimitado de `refresh_tokens` y entropía de `uuid4`
- **Archivo:línea:** `backend/app/core/security.py:55-57`; `backend/app/modules/refreshtokens/model.py:27-41`
- **Problema concreto:** `refresh_tokens` conserva filas expiradas/revocadas indefinidamente sin política de retención ni tarea de purga, y `create_refresh_token()` usa `str(uuid.uuid4())` (122 bits) en vez de `secrets.token_urlsafe(48)` (288 bits).
- **Impacto:** Degradación gradual de la tabla `refresh_tokens` y menor entropía que el estándar CSPRNG recomendado.
- **Fix recomendado:** Cambiar `create_refresh_token()` a `secrets.token_urlsafe(48)` y añadir tarea periódica de purga de tokens expirados hace > 30 días.

#### P3-04 · `usuarios.password_hash` atado a `String(60)` y regex decimal no-ASCII en configuración
- **Archivo:línea:** `backend/app/modules/usuarios/model.py:44`; `backend/alembic/versions/2d35ff30917f_create_identity_tables.py:49`; `backend/app/modules/configuracion/catalog.py:13`
- **Problema concreto:** `password_hash` usa `VARCHAR(60)` (exacto para bcrypt, insuficiente si en el futuro se migra a Argon2id ~97+ chars), y `_DECIMAL_PATTERN` en `catalog.py:13` omite `re.ASCII`, aceptando dígitos Unicode no arábigos (`"٥٠.٢٥"`).
- **Impacto:** Fricción para futuras mejoras criptográficas y edge case de normalización en configuración.
- **Fix recomendado:** Ampliar `password_hash` a `String(255)` en la migración v2 y usar `re.compile(r"^\d+(\.\d{1,2})?$", re.ASCII)`.

#### P3-05 · Fricciones menores de UX en frontend (drawer, badges, errores de modal y montaje innecesario)
- **Archivo:línea:** `frontend/src/features/cart/ui/CartSummary.tsx:23-28`; `frontend/src/features/order-visibility/ui/PedidoEstadoBadge.tsx:12`; `frontend/src/pages/{categorias,ingredientes,gestion-productos}/ui/*.tsx`; `frontend/src/widgets/app-shell/ui/AppShell.tsx:42,106`
- **Problema concreto:** El enlace `"Ir al catálogo"` en carrito vacío no cierra el `CartDrawer`; `PedidoEstadoBadge` pinta los 6 estados con el mismo color; cancelar un modal de eliminación tras un error deja el banner de error visible en la página; `AppShell` suscribe `useCartItemCount()` y monta `<CartDrawer />` incluso para usuarios anónimos o `STOCK`/`PEDIDOS`.
- **Impacto:** Pequeños tropiezos visuales y suscripciones innecesarias.
- **Fix recomendado:** Corregir durante el Bloque 2/3 al introducir el `Badge` semántico y desacoplar `AppShell`.

#### P3-06 · Roles `STOCK` y `PEDIDOS` sin acceso desde el menú a `/perfil`
- **Archivo:línea:** `frontend/src/shared/config/navigation.ts:30-56` vs `frontend/src/app/router.tsx:33`
- **Problema concreto:** Aunque `/perfil` es accesible a cualquier usuario autenticado, `NAV_GROUPS` solo lo muestra para `CLIENT`/`ADMIN`. Un usuario con rol puro `STOCK` o `PEDIDOS` no tiene link visible en la UI para cambiar su propia contraseña.
- **Impacto:** Operadores de cocina o stock no pueden gestionar sus credenciales sin escribir `/perfil` manualmente en la URL.
- **Fix recomendado:** Incluir acceso a `"Mi Perfil"` desde `UserMenu` (dropdown/link del avatar en el shell de Stitch) para todos los usuarios autenticados.

#### P3-07 · Mojibake en archivos OpenSpec y plugin SWC innecesario en Vite/Vitest
- **Archivo:línea:** `openspec/specs/auth/spec.md:5-171`; `openspec/specs/rate-limiting/spec.md:5-61`; `frontend/vite.config.ts:3`; `frontend/vitest.config.ts:3`
- **Problema concreto:** Dos specs contienen caracteres UTF-8 corruptos (`sesin`, `mǭximo`), y Vite 8 / Vitest 5 emite la advertencia `[vite:react-swc] We recommend switching to @vitejs/plugin-react for improved performance as no swc plugins are used` (además `@swc/core` requiere caché de binding nativo que complica entornos restringidos).
- **Impacto:** Documentación degradada y fricción en toolchain/tests.
- **Fix recomendado:** Normalizar UTF-8 en specs cuando se actualicen para v2 y migrar a `@vitejs/plugin-react` (con Oxc/Rolldown nativo de Vite 8).

#### P3-08 · Persistencia inconsistente de campos extra en `authStore` y metadatos obsoletos al re-agregar al carrito
- **Archivo:línea:** `frontend/src/features/auth/model/use-login.ts:24-27`; `frontend/src/features/auth/model/use-register.ts:24-27`; `frontend/src/features/users-admin/model/use-admin-users.ts:36-37`; `frontend/src/shared/stores/cart-store.ts:117-124`
- **Problema concreto:** `useLogin`/`useRegister`/`afterUserMutation` pasan el objeto completo `AuthUserResponse` (con `apellido`, `created_at`) a `authStore`, mientras `SessionBootstrap` y `AuthUser` solo definen `{ id, nombre, email, roles }`. En `cart-store.ts:117-124`, volver a agregar un producto ya presente incrementa `cantidad` pero conserva `item.producto` viejo (precio/imagen/nombre desactualizados).
- **Impacto:** Forma inconsistente en almacenamiento local y precios desactualizados en carrito cuando el usuario re-agrega un producto recién visto en catálogo.
- **Fix recomendado:** Mapear explícitamente a `AuthUser` en un helper único `toAuthUser(res)` y actualizar `producto` al hacer merge de líneas en `cartStore.addItem`.

---

## 3. Qué NO Tocar (Base Sólida de v1)

Estos módulos, patrones y contratos están bien resueltos y **conviene preservarlos intactos** (evolucionándolos sin romperlos) en v2:

1. **Unidad de Trabajo centralizada + guardia automatizada (`backend/app/core/uow.py` + `backend/tests/test_commit_hygiene.py`):** patrón probado que evita commits parciales; solo sumar modo read-only y cablear todos los repositorios faltantes (`categorias`, `ingredientes`).
2. **Actualizaciones atómicas de stock en SQL + bloqueo ordenado sin deadlocks (`backend/app/modules/productos/repository.py:200-245,262-275`):** `UPDATE ... WHERE (stock_cantidad + delta) >= 0 RETURNING` y `lock_by_ids` ordenado por `id` son ejemplares.
3. **Política pura de FSM desacoplada de framework y DB (`backend/app/modules/pedidos/fsm.py` + `frontend/src/features/order-fsm/model/fsm.ts`):** mantener el diseño de mapa declarativo de transiciones y roles (solo extender con la regla explícita para `EFECTIVO`/`TRANSFERENCIA` de `P1-01`).
4. **Inmutabilidad de snapshots e historial append-only (`pedidos`, `detalles_pedido`, `historial_estados_pedido`):** `direccion_snapshot` JSONB, `nombre_snapshot`, `precio_snapshot` y el registro cronológico append-only con `SISTEMA` (`usuario_id = NULL`) son contratos sólidos y estables.
5. **Envelope RFC 7807 y validación estricta `extra="forbid"` (`backend/app/shared/{errors,handlers,schemas}.py` + `frontend/src/shared/api/problems.ts`):** no romper la estructura `{ type, title, status, detail, instance, errors? }`; solo enriquecer `type` con slugs específicos por error de dominio.
6. **Modelo de ownership estricto en `direcciones` (`backend/app/modules/direcciones/service.py:52-56`):** scoping por `(id, usuario_id)` con `404` uniforme e índice único parcial `uq_direcciones_principal_por_usuario`.
7. **Catálogo curado de configuración con auditoría condicional (`backend/app/modules/configuracion/catalog.py` + `service.py`):** validación en un solo paso, persistencia atómica y preservación de `actualizado_por`/`actualizado_en` en claves sin cambio.
8. **Actualización diferencial de roles preservando `asignado_por_id` (`backend/app/modules/admin/repository.py:82-109`):** conserva la trazabilidad histórica de quién asignó cada rol.
9. **Infraestructura de tests backend contra PostgreSQL real (`backend/tests/conftest.py`):** migraciones reales de Alembic + limpieza ordenada por FK (`DELETE_ORDER`), evitando divergencias falsas de SQLite.
10. **Contratos estables `/api/v1/*`:** mantener rutas, métodos y shapes de respuesta actuales (cambios aditivos únicamente, como `payment_type_id` opcional, `GET /api/v1/configuracion/publica`, o `GET /api/v1/gestion/productos`) para no romper integraciones ni la suite de 765 tests frontend.
11. **Patrones sólidos en frontend:** `createApiClient` inyectable con `adapter` (`shared/api/client.ts`), `loadEnv` fail-fast (`shared/config/env.ts`), registro único de navegación RBAC (`shared/config/navigation.ts`), selectores atómicos Zustand, aritmética de carrito en centavos (`cart-store.ts:89-95`), tokenización PCI SAQ-A vía Brick y gráficos Recharts con tablas accesibles de respaldo (`features/metrics-dashboard/ui/*Chart.tsx`).

---

## 4. Roadmap Sugerido para v2 (en Bloques Chicos e Independientes)

### Bloque 1 — Seguridad y bugs P0/P1 del backend + estabilización de contratos de API
**Objetivo:** Cerrar todas las brechas de seguridad, corrupción financiera/stock y contratos rotos del backend antes de tocar el frontend.

1. **Auth, sesiones y RBAC (`P0-01`, `P0-02`, `P0-03`, `P0-09`, `P0-12`, `P1-02`, `P1-04`, `P1-15`):**
   - Rechazar `not user.activo` en `get_current_user`, `get_optional_current_user` y `POST /auth/refresh`; filtrar `deleted_at IS NULL` en `authenticate_user`.
   - Corregir doble emisión en `POST /auth/refresh` (reutilizar `outcome.issued.token`).
   - Revocar todos los refresh tokens en `POST /users/me/password` y aplicar rate limit.
   - Migrar `python-jose` → `PyJWT[crypto]`, añadir `iat`/`jti`/`iss`/`aud`, migrar hashing a `asyncio.to_thread`, y preparar cookies `HttpOnly; Secure; SameSite` para refresh token (con compatibilidad gradual o corte limpio coordinado con Bloque 2).
   - Corregir lock de último `ADMIN` (`FOR UPDATE` completo o advisory lock), mínimo 8 **caracteres** en `PasswordSchema`, y lectura de `get_settings()` en `seed.py`.
2. **Sanitización, validación e integridad de datos (`P0-10`, `P1-03`, `P1-13`, `P1-14`, `P1-18`):**
   - Validar `imagen_url` con `http://`/`https://` sin corromper `&`; ajustar `sanitize_text` para no HTML-entitizar texto JSON; aplicar `SanitizedStr` en `RegisterRequest`, `UpdateProfileRequest` y `ConfiguracionItemUpdate`.
   - Corregir crashes 500 (`excluir_alergenos="²"`, `hasta=9999-12-31`, cotas INT32/INT64), reemplazar `.ilike` de unicidad por `func.lower(...) == ...`, blindar CTEs con `NOT c.id = ANY(path)`, y capturar `IntegrityError` + `FOR UPDATE` en categorías y direcciones.
   - Restringir CORS (`allow_methods`/`allow_headers`), condicionar Swagger por entorno, agregar middleware de security headers y rate limit global + `/auth/refresh` + `/pagos/crear`.
3. **Pedidos, FSM, Pagos MercadoPago y Contratos v2 (`P0-04`, `P0-05`, `P0-06`, `P1-01`, `P1-05`, `P1-06`, `P1-07`, `P1-16`):**
   - Mover chequeo de ownership antes de validar transición en `PATCH /pedidos/{id}/estado`.
   - Resolver deadlock `EFECTIVO`/`TRANSFERENCIA` (permitir `PENDIENTE -> CONFIRMADO` a `PEDIDOS`/`ADMIN` cuando `forma_pago_codigo != "MERCADOPAGO"`).
   - Endurecer `pagos`: validar `monto` y `external_reference` en webhook, guarda monotónica de estado terminal, completar `_STATUS_MAP`, soportar `payment_type_id` (crédito/débito), reserva de stock con TTL o política de reembolso + manejo de timeout sin doble cobro, cola/tabla durable para webhooks e índice único `WHERE mp_status = 'approved'`.
   - Validar `exclusiones` en `POST /pedidos/validar`, exponer `GET /api/v1/configuracion/publica`, separar `GET /api/v1/gestion/productos` autenticado (o `401` ante Bearer expirado), y ajustar definición/timezone de métricas.
   - **Gate de cierre del Bloque 1:** pruebas de regresión en `pytest` para cada `P0`/`P1` + prueba E2E real de pago en MercadoPago Sandbox (cerrando CE-09/CE-11).

---

### Bloque 2 — Refactor mínimo de frontend para desacoplar lógica de la UI (Pre-Stitch)
**Objetivo:** Corregir bugs `P0`/`P1` del cliente, consolidar la base de tokens/primitivos del Design System de Stitch y extraer controladores headless en las páginas/componentes acoplados, **sin cambiar todavía el layout visual** (los 765 tests deben seguir en verde en cada PR).

#### Diagnóstico de acoplamiento actual (resumen)
- **Acoplamiento Bajo (listos para swap visual directo):** `CarritoPage`, `NotFoundPage`, `ForbiddenPage`, `SidebarNav`, `UserMenu`, `PaymentStep`, `PriceDriftNotice`, `ValidationProblems`, `SummaryStep`, `CategorySelect`, `CategoryTree`, `KpiCards`, `OrderStatusChart`, `SalesEvolutionChart`, `TopProductsChart`, `OrderHistoryTimeline`, `PedidoDetailView`, `PedidoEstadoBadge`, `PaymentResultView`, `PaymentStatusSection`, `ConfigField`, `RoleBadges`, `UserStatusBadge`.
- **Acoplamiento Medio (refactor ligero de contenedor/form):** `LoginPage`, `RegisterPage`, `AppShellLayout`, `PedidoDetallePage`, `PagarPage`, `PagoResultadoPage`, `PedidosPage`, `ProductoDetallePage`, `PerfilPage`, `AdminMetricasPage`, `LoginForm`, `RegisterForm`, `ProfileForm`, `ChangePasswordForm`, `AddressForm`, `UserEditForm`, `CartItemRow`, `ClearCartDialog`.
- **Acoplamiento Alto (extracción de controller headless obligatoria antes de Stitch):** `GestionProductosPage` (465 LOC, 7 hooks), `CheckoutPage`, `HomePage`, `GestionPedidosPage`, `AdminUsuariosPage`, `DireccionesPage`, `CategoriasPage`, `IngredientesPage`, `GestionStockPage`, `AdminConfiguracionPage`, `AppShell`, `CartDrawer`, `CartSummary`, `AddToCartControl`, `AddressStep`, `OrderConfirmation`, `OrderStateActions`, `CardPaymentPanel`.

#### Tareas mínimas del Bloque 2
1. **Seguridad y estabilidad de sesión/caché (`P0-07`, `P0-08`, `P0-11`, `P1-08`, `P1-09`, `P1-10`, `P1-11`, `P1-12`, `P1-19`):**
   - Corregir `session-refresh.ts` (retornar `false` tras cambio de sesión, no desloguear ante `status === 0`/`5xx`, verificar rotación previa) y `client.ts` (borrar `Authorization` si `!token`, soportar `skipErrorToast`, ignorar `ERR_CANCELED`).
   - Migrar sesión al esquema cookie `HttpOnly` + access token en memoria (coordinado con Bloque 1), centralizar `clearSessionState()` (limpia `QueryClient`, `confirmation-storage`, `uiStore` drawers) y corregir `SessionBootstrap` bajo `<StrictMode>`.
   - Unificar fábrica de query keys (`public` vs `management`) y completar invalidaciones (`useCrearPedido`, `useAvanzarEstado`, `PagoResultadoPage` al aprobar, `categories`/`ingredients`/`admin-users`); envolver la app en `ErrorBoundary`; endurecer `safeRedirectPath`.
   - Corregir bugs puntuales: `OrderConfirmation` solo muestra `"Ir a pagar"` para `MERCADOPAGO` `PENDIENTE`; `PagarPage` detecta intento activo; `CardPaymentPanel` mueve `initMercadoPago` a `useEffect` y envía `payment_type_id`; `cart-store` valida `Number.isFinite` y guarda nombres de ingredientes en exclusiones; `PerfilPage` usa contador monotónico; `HomePage` agrega `enabled: !hasInvalidRange` y ordena alérgenos.
2. **Consolidación `shared/lib` + limpieza FSD (`P2-09`, `P2-10`, `P3-01`):**
   - Extraer a `shared/lib/`: `useDebouncedValue`, `formatAddress`, `formatDateTime`, `normalizeFieldName`, `firstError`, `parsePositiveIntId`, `validation` (eliminar las 7+ copias duplicadas y los `as any`).
   - Corregir imports FSD (`DireccionesPage`, `AddressStep`, `use-login`/`use-register`), eliminar `payment-store.ts`, `PlaceholderPage`, ruta `/` duplicada y `@mercadopago/sdk-js`.
3. **Fundación Design System Stitch + primitivos `shared/ui` (`P2-07`, `P2-08`, `P1-17`):**
   - Configurar en `frontend/src/app/styles/index.css` los tokens semánticos del `Food Store — Unified Design System` (`#C23E19` Terracotta, `#F9F8F6` background, `#FFFFFF` surface, `#E7E5E4` outline-variant, `#FDF0E0` warm-cream, status `success`/`warning`/`error`/`info`, tipografías `Plus Jakarta Sans` + `Spline Sans` + `Spline Sans Mono`, radios `4/8/12/16/20/full`) y definir estrategia de tema (light-only alineado a Stitch o tokens `.dark` completos).
   - Agregar `lucide-react` (o Material Symbols) y completar `shared/ui` con `Select`, `Textarea`, `Checkbox`, `Badge`, `Alert`, `Card`, `Table`, `Pagination`, `EmptyState`, `ConfirmDialog`, `Drawer` (con focus trap + scroll lock), `PageContainer`, y actualizar `Modal` (`size`, `max-h-[90vh] overflow-y-auto`). *(Nota: actualizar los 5 tests acoplados a clases: `variants.test.ts`, `button.test.tsx`, `modal.test.tsx`, `CartDrawer.test.tsx`, `toast.test.tsx`.)*
4. **Extracción de hooks headless (`use*Controller`) (`P2-06`):**
   - Extraer `useCatalogController`, `useCartController`, `useAddToCart`, `useCheckoutController`, `useCardPaymentController`, `useGestionProductosController` (+ componente `ProductForm`), `useGestionPedidosController`, `useOrderStateActionsController`, `useAdminUsuariosController`, `useDireccionesController`, `useCategoriasController`, `useIngredientesController`, `useGestionStockController`, `useAdminConfiguracionController`, `useAdminMetricasController`, y levantar el cableado de `AppShell` hacia `AppShellLayout`.

---

### Bloque 3 — Integración incremental de las nuevas vistas de Stitch
**Objetivo:** Conectar las 12 pantallas del proyecto Stitch `Food Store Management System` (más las 4 rutas v1 sin pantalla aún) en oleadas pequeñas, verificando que los tests funcionales sigan en verde tras cada módulo.

| Oleada | Módulo / Vista | Pantalla Stitch de referencia | Rutas v1 que cubre | Notas clave de integración |
|--------|----------------|-------------------------------|--------------------|----------------------------|
| **3.1** | Shell, Navegación y Errores | Design System (Topbar 64px Cliente + Sidebar 240px Ops/Admin) | Layout global, `/403`, `*` (404) | Dos variantes de shell según rol (topbar centrada `max-w-7xl` para Cliente/anónimo; sidebar fijo 240px para Operaciones/Admin); incluir enlace `Mi Perfil` en `UserMenu` (`P3-06`). |
| **3.2** | Autenticación | `1. Login / Register` | `/login`, `/register` | Mantener ambas rutas; compartir vista split-panel Stitch con tabs sincronizados a la URL (conservando `location.state.from`). |
| **3.3** | Catálogo Público y Detalle | `2. Catálogo (Cliente)` + *(diseñar detalle con tokens Stitch)* | `/`, `/productos/:id` | Incorporar botón rápido `"+ Agregar"` en cards del catálogo (solo productos sin personalización obligatoria o abriendo detalle), filtros con chips de alérgenos y `GET /configuracion/publica` (banner `mensaje_sistema`/`horario_atencion`). |
| **3.4** | Carrito, Checkout y Pagos | `3. Mi Carrito & Checkout` + *(diseñar `/pagar` y resultado con tokens Stitch)* | `/carrito`, `/checkout`, `/pagar/:pedidoId`, `/pagar/:pedidoId/resultado` | Unificar experiencia fluida Carrito ↔ Checkout manteniendo rutas `/carrito` y `/checkout`; nombres reales de exclusiones; integrar CardPayment Brick con estilo Stitch y polling sincronizado. |
| **3.5** | Mis Pedidos, Perfil y Direcciones | `4. Mis Pedidos`, `5. Mis Direcciones & Perfil` + *(diseñar detalle pedido)* | `/pedidos`, `/pedidos/:pedidoId`, `/perfil`, `/direcciones` | Mantener `/perfil` y `/direcciones` como rutas con vista unificada por pestañas; diferenciar colores de estado en `PedidoEstadoBadge`; reemplazar `window.confirm` por `ConfirmDialog`. |
| **3.6** | Gestión de Catálogo y Stock | `6. Gestión: Productos`, `7. Gestión: Categorías`, `8. Gestión: Ingredientes`, `9. Gestión: Stock` | `/gestion/productos`, `/gestion/categorias`, `/gestion/ingredientes`, `/gestion/stock` | Usar `Table` y `Drawer`/`Modal size="lg"` con scroll; paginación/búsqueda real de ingredientes en formulario de producto; usar endpoint de gestión autenticado (`P1-05`). |
| **3.7** | Panel de Pedidos (Cocina/Despacho) | `10. Panel de Pedidos (Cocina/Despacho)` | `/gestion/pedidos` | Migrar de tabla+detalle inferior a vista Kanban/operativa con slide-over de detalle y acciones FSM (incluyendo confirmación de `EFECTIVO`/`TRANSFERENCIA` del Bloque 1). |
| **3.8** | Administración (Usuarios, Métricas, Config) | `11. Administración: Usuarios`, `12. Administración: Métricas & Analytics` + *(diseñar Config con tokens Stitch)* | `/admin/usuarios`, `/admin/metricas`, `/admin/configuracion` | Re-estilizar Recharts con tokens semánticos Terracotta/Success/Warning/Slate manteniendo tablas accesibles; eliminar fetch duplicado de `pedidos-por-estado`. |

---

### Bloque 4 — Performance, limpieza final y pruebas de verificación
**Objetivo:** Optimizar rendimiento de DB y bundle, eliminar deuda técnica remanente y blindar v2 con pruebas integrales.

1. **Base de datos y backend (`P2-01`, `P2-02`, `P2-03`, `P2-04`, `P3-02`, `P3-03`, `P3-04`):**
   - Migración Alembic v2: `ARRAY(BigInteger)` en `detalles_pedido.personalizacion`, `password_hash String(255)`, índices faltantes (`pedidos.direccion_id`, `(usuario_id, created_at DESC)`, `(estado_codigo, created_at)`, `usuarios_roles.rol_codigo`, `usuarios.created_at`, `refresh_tokens(usuario_id, revoked_at)`, `pg_trgm` GIN en `productos.nombre`, `uq_pagos_pedido_aprobado`).
   - Sincronizar `__table_args__` en SQLModel + `compare_server_default=True` + check automatizado `alembic check` y `downgrade base → upgrade head`.
   - Eliminar N+1 (`_serializar_historial`, `_validate_*_entries`, `_resolve_actor_name`), usar `COUNT(*) OVER()` en `list_catalog`, unificar `TimestampMixin` y `escape_like_term`, cablear todos los repos en `UnitOfWork`, configurar pool + `lifespan` + `/health/ready` y job de purga de `refresh_tokens`.
2. **Frontend performance y tooling (`P2-05`, `P2-13`, `P3-07`):**
   - Implementar `React.lazy` + `<Suspense>` por ruta en `router.tsx`, propagar `AbortSignal` en `shared/api/*`, corregir doble-fetch de paginación, migrar a `@vitejs/plugin-react`, optimizar `vitest.config.ts` (`vmThreads`), configurar Biome/ESLint + Ruff y limpiar código muerto (`P3-01`, `P3-02`).
3. **Verificación integral (`P2-11`, `P2-12`):**
   - Suite E2E con Playwright cubriendo los 5 flujos críticos contra backend + PostgreSQL reales (auth/refresh/desactivación, catálogo/carrito, checkout/price-drift, pago/webhook, FSM/admin).
   - Tests de integración frontend con MSW para interceptores, toasts y expiración de sesión.
   - Gate final de release v2: `pytest --cov --cov-fail-under=85`, `alembic check`, `alembic downgrade base && alembic upgrade head`, `npm run typecheck`, `npm test`, `npm run build` (verificando chunks separados por ruta) y suite Playwright en verde.
