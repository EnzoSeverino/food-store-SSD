# Backlog Pre-Producción — Food Store v2

> **Estado:** ✅ **Cerrado — v2 lista para producción (2026-12-27)**  
> **Decisiones confirmadas:** **D1** (`MERCADOPAGO` Checkout Pro + `TARJETA` CardPayment Brick + `EFECTIVO` auto-confirmado; `TRANSFERENCIA` deshabilitada) · **D2** (`clearSessionState()` vacía carrito) · **D3** (Google Identity Services + vinculación por email verificado) · **D4** (`@radix-ui/react-select` custom Stitch) · **D5A** (Vercel + Render/Railway `Dockerfile` + `docs/DEPLOY.md`) · **D6A** (CI GitHub Actions 3 jobs con `concurrency` y artefactos E2E en fallo) · **D7A** (Bloque E dividido en E.1 y E.2) · **D8A** (16 capturas v2 en `docs/screenshots/`).  
> **Gate final v2 verificado:** Alembic `e1f2a3b4c5d6` (`downgrade base → upgrade head → check` OK) · Ruff `0` errores · Backend pytest **`954/954`** (`93.29%` cobertura real con `concurrency = greenlet,thread`) · Frontend `tsc`/`typecheck:e2e`/`biome lint`/`format:check`/`build` en verde + Vitest **`140/140` archivos (`981/981` tests)** · Playwright E2E **`5/5`** (`33.0s`).

- **Fecha:** 2026-12-27
- **Propósito:** hoja de ruta única y acotada para resolver los bugs detectados en QA manual y las mejoras clave que cierran **v2** antes de publicar a producción. Cualquier idea nueva fuera de esta lista se difiere a **v3**.
- **Reglas obligatorias del repositorio:** seguir [AGENTS.md](../AGENTS.md) en todo momento:
  - **Nunca ejecutar `git commit`** (el usuario commitea manualmente; sugerir mensaje Conventional Commits al cerrar cada bloque).
  - Trabajar en **bloques chicos e independientes**, presentando plan breve y confirmando decisiones abiertas antes de editar código.
  - Actualizar `openspec/specs/` antes o junto a cualquier cambio de contrato HTTP o de dominio.
  - Preservar la base sólida de v1: `UnitOfWork` como único dueño de `commit()`/`rollback()` (`backend/tests/test_commit_hygiene.py`), RFC 7807 (`application/problem+json`), `BaseSchema(extra="forbid")`, updates atómicos de stock en SQL, snapshots inmutables de pedidos y compatibilidad `/api/v1/*`.
- **Entorno Windows / PowerShell:**
  - **Backend (`backend/`):** `.\.venv\Scripts\python.exe -m pytest|alembic|ruff` enlaza al Python del host y usa PostgreSQL local → requiere `BypassSandbox: true`.
  - **Frontend (`frontend/`):** `npx tsc --noEmit`, `npm run typecheck:e2e`, `npm run lint`, `npm run format:check`, `npm run build` y `npx vitest run` corren dentro del sandbox. Solo `npm install`, servidores locales accesibles desde browser y Playwright (`npm run test:e2e`) requieren `BypassSandbox: true`.

---

## 1. Baseline actual verificado (punto de partida)

- **Migración v1 → v2 completada:** Bloques 1 (seguridad backend), 2 (desacople/tokens/primitivos frontend), 3 (vistas Stitch, 0 clases legacy) y 4 (4.1 DB/performance/ruff, 4.2 code splitting/AbortSignal/Biome, 4.3 MSW + 5 specs Playwright E2E).
- **Validación real contra MercadoPago Sandbox (Orders API `/v1/orders` + webhook HMAC entrante):**
  - `backend/app/modules/pagos/gateway.py`: `processing_mode: "automatic"`, omisión de `issuer_id` y `notification_url` (rechazados por `/v1/orders`), prioridad de `transactions.payments[0].status_detail`, soporte de HTTP `402` con `response["data"]` como `rejected`.
  - `backend/app/modules/pagos/webhook.py`: normalización `data.id.lower()`, soporte de `ts` en segundos y milisegundos, logging de motivo de rechazo sin exponer secreto.
  - `backend/app/modules/pagos/service.py`: `confirmar_pedido_por_pago()` idempotente para estados ya confirmados (`CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`).
- **Checks en verde:**
  - **Backend:** `ruff check app tests alembic` → `0 errores`; `alembic heads` → `c9d0e1f2a3b4 (head)`; `alembic check` + `downgrade base → upgrade head` sobre `TEST_DATABASE_URL` → limpio; `pytest --cov=app --cov-fail-under=85` → `919/919` (`86.81%`, más 6 regresiones añadidas luego en `tests/modules/pagos/`, total `145/145` en suite `pagos` + `commit_hygiene`).
  - **Frontend:** `npx tsc --noEmit` → `0`; `npm run typecheck:e2e` → `0`; `npm run lint` (`biome lint .`) → `0 errores` (4 warnings intencionales); `npm run format:check` → `0`; `npm run build` → `1.60s` (`index-*.js` `614.91 kB`, `index-*.css` `37.83 kB`, `admin-metricas-*.js` `489.14 kB`); `npx vitest run` → `134/134` archivos, `913/913` tests (`21.39s`, incl. MSW y `structure.test.ts`); `npm run test:e2e` → `5/5` specs Playwright (`33.9s`).
  - *Nota Vite 8:* si el dev server local está corriendo en `:5173`, `playwright` choca con `vite:command-lock` salvo que se agregue `--bypass-lock` o se cierre el dev server.

---

## 2. Arreglos / Bugs detectados en QA manual (`B1` – `B7`)

### `B1` · Navbar y Sidebar permanecen visibles en `/login` y `/register`
- **Archivos:** `frontend/src/app/router.tsx` (rutas `/login`, `/register`), `frontend/src/app/layouts/app-shell-layout.tsx`.
- **Causa raíz confirmada:** `/login` y `/register` están declaradas como hijas de `<AppShellLayout />`, que siempre renderiza `<AppShell>` (topbar o sidebar).
- **Objetivo:**
  - Mover `/login` y `/register` fuera del chrome de `AppShell` (layout limpio de autenticación con `<Suspense fallback={<RouteFallback />}>` y `errorElement`).
  - Verificar redirección automática al home del rol si un usuario ya autenticado navega manualmente a `/login` o `/register`.

### `B2` · Pedidos en Efectivo/Transferencia quedan en `PENDIENTE` (requieren confirmación en Panel de Pedidos)
- **Archivos:** `backend/app/modules/pedidos/fsm.py`, `backend/app/modules/pedidos/service.py`, `frontend/src/features/checkout/ui/OrderConfirmation.tsx`, `openspec/specs/pedido-fsm/spec.md`.
- **Causa raíz confirmada:** comportamiento diseñado en Bloque 1.2 (`P1-01`) para que `PEDIDOS`/`ADMIN` confirmen recepción del pago antes de descontar stock.
- **Objetivo:** resolver junto con `M2` (ver Decisiones Abiertas **D1**): o bien mantener confirmación manual explicándola con claridad en `OrderConfirmation`, o bien auto-confirmar `EFECTIVO` al crear el pedido (actualizando `pedido-fsm/spec.md` y tests).

### `B3` · Fuga del carrito entre usuarios en la misma pestaña
- **Archivos:** `frontend/src/shared/lib/session-cleanup.ts` (`L22-L42`), `frontend/src/shared/stores/cart-store.ts`, `frontend/src/features/auth/model/use-login.ts`, `frontend/src/features/auth/model/use-logout.ts`.
- **Causa raíz confirmada:** `clearSessionState()` limpia `sessionStorage` (`food-store-checkout-pedido-id`), `queryClient` y drawers, pero **preserva intacto `food-store-cart`** en `localStorage`. Si el Usuario A agrega productos y cierra sesión, el Usuario B ve el carrito del Usuario A. *(Los pedidos de confirmación ajenos ya están aislados correctamente.)*
- **Objetivo:** garantizar aislamiento total entre cuentas (ver Decisión Abierta **D2**: vaciar carrito al cerrar sesión/cambiar de usuario o particionar por `userId`). Agregar test de regresión unitario y E2E.

### `B4` · Validación de campos en MercadoPago CardPayment Brick
- **Archivos:** `frontend/src/features/payments/ui/CardPaymentPanel.tsx`, `frontend/src/features/payments/model/use-card-payment-controller.ts`.
- **Nota técnica importante:** en **MercadoPago Sandbox**, los servidores de prueba ignoran intencionalmente valores de CVV/vencimiento/DNI y deciden el resultado por el nombre del titular (`APRO`/`CONT`/`OTHE`/`CALL`).
- **Objetivo:** auditar la configuración de `CardPayment` Brick (y `onSubmit`/errores inline) para confirmar qué validaciones client-side aplica el SDK y endurecer cualquier validación previa al envío que falte (vencimiento futuro, longitud de CVV, formato de documento) con feedback claro en español.

### `B5` · Permite borrar ingredientes asociados a productos y siguen apareciendo en el detalle
- **Archivos:** `backend/app/modules/ingredientes/service.py` (`L101-L105`), `backend/app/modules/ingredientes/repository.py`, `backend/app/modules/productos/repository.py`, `frontend/src/features/ingredients/model/errors.ts`.
- **Causa raíz doble confirmada:**
  1. `delete_ingredient()` ejecuta `soft_delete()` sin verificar si el ingrediente está vinculado a productos activos (a diferencia de `categorias/service.py`).
  2. La lectura de ingredientes del producto no filtra `Ingrediente.deleted_at.is_(None)`, por lo que un ingrediente eliminado sigue mostrándose en el detalle del producto.
- **Objetivo:**
  - Bloquear la baja de ingredientes asociados a productos activos con `409 Conflict` (`type_slug` estable, mensaje claro en español en UI).
  - Filtrar `Ingrediente.deleted_at.is_(None)` en las consultas de lectura/exclusiones de producto como defensa en profundidad.
  - Preservar la edición de nombre / `es_alergeno` reflejándose correctamente en productos asociados.
  - Cubrir ambos casos con tests de regresión backend y frontend.

### `B6` · Problemas generales de diseño responsive
- **Archivos:** `frontend/src/widgets/app-shell/`, todas las vistas en `frontend/src/pages/`, tablas/filtros/modales/drawers en `frontend/src/shared/ui/` y `frontend/src/features/`.
- **Objetivo:** auditoría y corrección sistemática en **`375px` (mobile)**, **`768px` (tablet)** y **`1280px`/`1440px` (desktop)**:
  - Sin overflow horizontal no deseado.
  - Navbar/sidebar colapsables y utilizables en mobile/tablet.
  - Tablas legibles (scroll contenedor limpio o layout adaptativo en mobile).
  - Filtros, cards, modales, drawers y wizards de checkout/pago bien alineados y con espaciado consistente.
  - Verificar visualmente con capturas Playwright en los 3 breakpoints.

### `B7` · Parpadeo / re-render al navegar entre secciones del navbar Cliente
- **Archivos:** `frontend/src/app/router.tsx` (`L12-L46`), `frontend/src/app/layouts/app-shell-layout.tsx` (`L75-L77`), `frontend/src/widgets/app-shell/ui/AppShell.tsx`.
- **Causa raíz confirmada:** rutas livianas frecuentes del cliente (`CarritoPage` `0.54 kB`, `PedidosPage` `7.60 kB`, `DireccionesPage` `6.47 kB`, `PerfilPage` `9.78 kB`) están envueltas en `React.lazy` + `<Suspense fallback={<RouteFallback />}>`, provocando desmontaje → fallback → montaje en cada clic del navbar.
- **Objetivo:**
  - Hacer eager (o precargar) las vistas livianas del flujo cliente (`CarritoPage`, `PedidosPage`, `DireccionesPage`, `PerfilPage`, y evaluar `ProductoDetallePage`) manteniendo lazy los chunks pesados (`AdminMetricasPage` `489.14 kB`, `PagarPage`/`payments`, paneles `gestion-*` y `admin-*`).
  - Evitar re-renders innecesarios en `AppShellLayout` / `AppShell` y usar `placeholderData` / transiciones suaves al cambiar filtros/páginas.

---

## 3. Mejoras / Cambios para cierre de v2 (`M1` – `M8`)

### `M1` · Login con Google
- **Alcance backend:** endpoint `POST /api/v1/auth/google`, verificación de ID Token con `google-auth`, revisión de `usuarios.password_hash` (nullable vía migración Alembic si las cuentas Google no tienen contraseña local, o manejo seguro de usuarios solo-OAuth en login/cambio de password), emisión de `access_token` + cookie `HttpOnly` de refresh idéntica a `/auth/login`, env vars `GOOGLE_CLIENT_ID` en `backend/.env.example` y `VITE_GOOGLE_CLIENT_ID` en `frontend/.env.example`, actualización de `openspec/specs/auth/spec.md`.
- **Alcance frontend:** botón `"Continuar con Google"` en `LoginPage` y `RegisterPage`, degradando limpiamente (oculto o deshabilitado con aviso) si `VITE_GOOGLE_CLIENT_ID` no está configurado.
- **Requiere:** confirmar Decisión Abierta **D3**.

### `M2` · Rediseño de Métodos de Pago (MercadoPago Checkout Pro vs Tarjeta vs Efectivo/Transferencia)
- **Planteo del usuario:**
  - Que la opción **Mercado Pago** redirija al checkout de Mercado Pago (Checkout Pro / preferencia con `init_point` y monto pre-cargado para pagar con saldo en cuenta, transferencia/QR o tarjeta dentro de MP), con `back_urls` de retorno y webhook.
  - Que exista una opción separada **Tarjeta** que muestre el formulario embebido actual (`CardPayment` Brick + Orders API `/v1/orders`).
  - Evaluar si **Transferencia** se mantiene, se fusiona con Mercado Pago o se reemplaza por **Tarjeta**.
- **Impacto:** `formas_pago` (`seed.py` / migración si cambia catálogo), `openspec/specs/{pagos,pedidos,pedido-fsm}/spec.md`, `backend/app/modules/pagos/`, `frontend/src/features/checkout/`, `frontend/src/features/payments/`, `frontend/src/pages/pagar/`.
- **Requiere:** confirmar Decisión Abierta **D1**.

### `M3` · En cuenta `ADMIN`, "Mis Pedidos" (`/pedidos`) debe mostrar solo los pedidos propios
- **Archivos:** `backend/app/modules/pedidos/router.py`, `backend/app/modules/pedidos/service.py`, `frontend/src/shared/api/pedidos.ts`, `frontend/src/pages/pedidos/ui/PedidosPage.tsx`, `openspec/specs/pedidos/spec.md`.
- **Causa raíz confirmada:** `GET /api/v1/pedidos` devuelve todos los pedidos si el actor tiene rol `ADMIN` o `PEDIDOS`, y `PedidosPage` reutiliza ese endpoint sin filtrar por usuario propio.
- **Objetivo:** agregar parámetro query aditivo `solo_propios: bool = False` en `GET /api/v1/pedidos`. `PedidosPage` envía `solo_propios=true` (ve solo los pedidos creados por esa cuenta); `GestionPedidosPage` ("Panel de Pedidos") mantiene la vista global de todos los pedidos.

### `M4` · Colores distintos para `CONFIRMADO` y `EN_CAMINO` en `PedidoEstadoBadge`
- **Archivos:** `frontend/src/features/order-visibility/ui/PedidoEstadoBadge.tsx`, `frontend/src/shared/ui/badge/badge.tsx`, `frontend/src/app/styles/index.css`.
- **Causa raíz confirmada:** tanto `CONFIRMADO` como `EN_CAMINO` mapean a `variant: 'info'`.
- **Objetivo:** asignar 6 variantes/colores claramente diferenciados (uno por estado: `PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`), respetando tokens Stitch y contraste WCAG AA.

### `M5` · Mensajes de error en español en Categorías (y revisión en Ingredientes/Gestión)
- **Archivos:** `backend/app/modules/categorias/service.py`, `frontend/src/features/categories/model/errors.ts`, `frontend/src/features/ingredients/model/errors.ts`.
- **Causa raíz confirmada:** el backend emite `detail`/`errors[].message` en inglés (`"A category with this name already exists at the same level."`, `"Category has active child categories; reassign or remove them first."`, `"Category has active associated products; reassign them first."`) y el frontend los muestra tal cual.
- **Objetivo:** emitir `type_slug` estables desde backend (`duplicate-category`, `category-has-children`, `category-has-products`, `ingredient-in-use`, etc.) y mapearlos en el frontend a mensajes claros en español (sin romper assertions de status/contrato existentes).

### `M6` · Orden canónico de roles en Usuarios (`Administrador - Pedidos - Stock - Cliente`)
- **Archivos:** `frontend/src/features/users-admin/ui/RoleBadges.tsx`, `frontend/src/features/users-admin/model/format.ts`.
- **Objetivo:** ordenar siempre los roles con prioridad `['ADMIN', 'PEDIDOS', 'STOCK', 'CLIENT']` (`Cliente` siempre al final).

### `M7` · Animaciones fluidas en toda la app
- **Archivos:** `frontend/src/app/styles/index.css`, `frontend/src/shared/ui/{modal,drawer,toast,select,card,button}/`, layouts y páginas.
- **Objetivo:** incorporar transiciones sutiles y consistentes (entrada de vistas, apertura/cierre de modales/drawers/dropdowns/toasts, micro-interacciones en cards/tabs/botones), respetando `@media (prefers-reduced-motion: reduce)` y sin perjudicar tests ni rendimiento.

### `M8` · `Select` custom consistente con el Design System Stitch en toda la app
- **Archivos:** `frontend/src/shared/ui/select/select.tsx` (y sus tests/consumidores).
- **Causa raíz confirmada:** usa `<select>` nativo; el desplegable hereda el estilo del sistema operativo/navegador en lugar del diseño Stitch.
- **Objetivo:** reemplazar por un componente `Select` custom accesible (ARIA combobox/listbox, navegación por teclado, portal para evitar recortes por `overflow`, z-index sobre modales, estética Stitch unificada) manteniendo compatibilidad con labels accesibles y Testing Library.
- **Requiere:** confirmar Decisión Abierta **D4**.

---

## 4. Decisiones abiertas a confirmar antes de editar

- **D1 (`M2` + `B2` — Métodos de pago y confirmación de `EFECTIVO`):**
  1. ¿Qué opciones finales quedan en `formas_pago`? Ej.: `EFECTIVO`, `TARJETA` (CardPayment Brick embebido), `MERCADOPAGO` (Checkout Pro con redirect). ¿Se elimina `TRANSFERENCIA` o se mantiene?
  2. ¿`EFECTIVO` sigue requiriendo confirmación manual en Panel de Pedidos (mejorando el texto en `OrderConfirmation`) o se auto-confirma al crear el pedido?
- **D2 (`B3` — Carrito entre usuarios):**
  1. *(Recomendado)* Vaciar `cartStore` en `clearSessionState()` al hacer logout/cambiar de usuario (simple, cero riesgo de fuga).
  2. Alternativa: guardar carritos separados por `userId` (y `guest`) en `localStorage`.
- **D3 (`M1` — Login con Google):**
  1. *(Recomendado)* Google Identity Services (ID Token en frontend → `POST /api/v1/auth/google` validado con `google-auth`), más limpio para SPA + cookie `HttpOnly`.
  2. ¿Si ya existe una cuenta local con el mismo email verificado por Google, se vincula automáticamente?
- **D4 (`M8` — Implementación de `Select` custom):**
  1. *(Recomendado)* Instalar `@radix-ui/react-select` (accesibilidad WAI-ARIA, teclado y portales resueltos de fábrica).
  2. Alternativa: implementación propia sin dependencias nuevas.

---

## 5. Roadmap recomendado (5 bloques chicos e independientes)

| Bloque | Ítems | Dependencias | Entregable / Verificación clave |
|--------|-------|--------------|----------------------------------|
| **Bloque A** | `B3`, `B5`, `M3`, `M4`, `M5`, `M6` | Confirmar **D2** | Regresiones backend (`ingredientes`, `categorias`, `pedidos?solo_propios=true`) + tests frontend (aislamiento carrito, badges distintos, errores ES, orden roles). |
| **Bloque B** | `B1`, `B7`, `M1` | Confirmar **D3** | Layout limpio `/login` y `/register`, rutas cliente sin parpadeo lazy, `POST /api/v1/auth/google` + botón Google + `openspec/specs/auth/spec.md`. |
| **Bloque C** | `B2`, `B4`, `M2` | Confirmar **D1** | Specs `pagos`/`pedidos`/`pedido-fsm`, integración Checkout Pro + Tarjeta embebida + validación Brick, prueba real en MercadoPago Sandbox. |
| **Bloque D** | `M8`, `B6`, `M7` | Confirmar **D4** | `Select` custom global, auditoría responsive `375/768/1280/1440px` y animaciones con `prefers-reduced-motion`. |
| **Bloque E** | Cierre y Deploy | A–D en verde | Gate final v2 completo, recaptura `docs/screenshots/` v2, `README.md`, CI GitHub Actions y configuración productiva (`ENVIRONMENT=production`, `COOKIE_SECURE=true`, Redis rate limit, cron purga `refresh_tokens`). |

---

## 6. Diferido a v3
- Nuevas funcionalidades de negocio, mejoras adicionales de UX o refactors no listados en `B1–B7` / `M1–M8`. El foco de este ciclo es estabilizar, pulir y publicar **v2** a producción.
