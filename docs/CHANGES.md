# Food Store — Mapa de Changes

Roadmap completo de implementación de Food Store bajo Spec-Driven Development con OPSX.
Este documento es la fuente de verdad del orden de trabajo: define **qué** se construye en cada
change, **qué historias de usuario** cubre y **de qué depende**.

Fuentes analizadas:

| Documento | Qué aporta a este mapa |
|-----------|------------------------|
| `docs/Descripcion.txt` | Visión, actores, arquitectura por capas, ERD, FSM, API, patrones |
| `docs/Integrador.txt` | Spec técnica v5: contratos de endpoints, PKs semánticas, UoW, MercadoPago |
| `docs/Historias_de_usuario.txt` | 77 US (US-000 a US-076) con criterios de aceptación y reglas de negocio |

---

## 1. Qué es un change (recordatorio operativo)

Un **change** es la unidad mínima de trabajo del flujo SDD. Vive en `openspec/changes/<nombre>/` y
contiene tres artefactos que se aprueban **antes** de escribir código:

```
openspec/changes/<nombre>/
├── proposal.md   ← QUÉ se construye y POR QUÉ
├── design.md     ← CÓMO (arquitectura, modelos, endpoints, decisiones)
└── tasks.md      ← checklist atómica de implementación
```

Ciclo: `/opsx:propose` → revisión de artefactos → `/opsx:apply` → `/opsx:archive`.
Al archivar, los delta specs se sincronizan en `openspec/specs/<capability>/spec.md` y quedan como
contexto de los changes siguientes.

**Definition of Done de un change** (aplica a todos los de este mapa):

1. `proposal.md` + `design.md` + `tasks.md` revisados y aprobados.
2. Todas las tareas marcadas; el código compila y corre.
3. Migración de Alembic propia (si toca el modelo de datos) aplicable y reversible.
4. Tests de las reglas de negocio del change en verde.
5. `openspec/specs/` actualizado y change archivado en `openspec/changes/archive/`.
6. Commits con conventional commits, sin mezclar dos changes.

---

## 2. Criterios de descomposición

Estas son las decisiones de diseño del roadmap. Están acá para que cualquier desvío posterior sea
consciente y no accidental.

| # | Decisión | Motivo |
|---|----------|--------|
| D1 | **Un change = una capability vertical** (tabla + repositorio + servicio + router + UI + specs), no una capa técnica | Permite archivar una funcionalidad completa y testeable. Un change "todos los routers" no se puede verificar de punta a punta. |
| D2 | **Frontend y backend del mismo slice van juntos** | El criterio de aceptación de casi toda US es observable en pantalla. Separar "backend de pedidos" de "UI de pedidos" duplica el diseño y deja artefactos sin consumidor. |
| D3 | **El ERD v5 es el estado objetivo, no el estado inicial.** Cada change crea con su propia migración Alembic las tablas de su dominio | Un baseline con 16 tablas vacías genera código muerto y hace imposible revisar el diseño de cada dominio. La reversibilidad (`alembic downgrade -1`) se mantiene por change. |
| D4 | **`US-069`, `US-070`, `US-071` se absorben en `orders-creation`** | Son validaciones y feedback del mismo contrato `POST /pedidos`. Un change que solo agrega un endpoint de pre-validación no tiene valor independiente y obliga a diseñar dos veces el mismo flujo de checkout. |
| D5 | **`US-064` se absorbe en `products-catalog-stock` y `US-065` en `order-fsm`** | Son "paridad de permisos": agregar `ADMIN` a la lista de `require_role` de endpoints ya existentes. No justifican change propio. |
| D6 | **`US-005` (asignación de roles) va a `users-admin`, no a `auth-jwt-rbac`** | `auth-jwt-rbac` construye la sesión y el mecanismo `require_role`; `users-admin` es la administración de cuentas. Mantiene el change de auth acotado a identidad y sesión. |
| D7 | **Tests y sanitización van dentro de cada change**, no en un change final | Un change "tests de todo" llega tarde y se convierte en deuda. `US-068` y `US-074` sí van a la fundación porque son infraestructura transversal. |
| D8 | **Cada change declara qué specs sincroniza** | Garantiza que al archivar quede una capability coherente en `openspec/specs/`, sin secciones huérfanas. |

**Orden de sprints del documento de historias**: se respeta la lógica (infraestructura → auth →
catálogo → carrito → pedidos → pagos → admin), pero se corrige un problema de secuencia del
documento original: EPIC 11 (pagos) aparece antes de EPIC 12 (FSM), lo que obligaría al webhook a
implementar la confirmación y el descuento de stock por su cuenta. En este mapa la FSM se construye
**antes** de pagos, y el webhook solo invoca `avanzar_estado()`.

---

## 3. Vista de conjunto

18 changes en 7 olas (gates). Un gate se cierra cuando **todos** sus changes están archivados:
recién entonces se puede proponer el gate siguiente.

```
OLA 0 — Fundación
  [01] setup-backend-foundation        [02] setup-frontend-foundation

OLA 1 — Identidad y acceso
  [03] auth-jwt-rbac ──> [04] app-shell-role-navigation
                   └──> [05] user-profile

OLA 2 — Catálogo
  [06] categories-hierarchy ──┐
  [07] ingredients-allergens ─┴──> [08] products-catalog-stock

OLA 3 — Compra del cliente
  [09] delivery-addresses ──┐
  [10] shopping-cart ───────┴──> [11] orders-creation

OLA 4 — Ciclo de vida del pedido
  [12] order-fsm ──> [13] order-visibility ──> [14] payments-mercadopago

OLA 5 — Administración
  [15] users-admin        [16] metrics-dashboard        [17] system-config

OLA 6 — Entrega
  [18] hardening-delivery
```

**Camino crítico** (ningún atajo posible):

```
01 → 03 → 08 → 10 → 11 → 12 → 13 → 14 → 18
```

Lo que puede ir en paralelo dentro de cada ola:

- Ola 0: `01` y `02` (contrato `/api/v1` cerrado en el design de `01`).
- Ola 1: `04` y `05` comparten `03` pero no se tocan entre sí.
- Ola 2: `06` y `07` son independientes; `08` necesita ambas.
- Ola 3: `09` no depende del catálogo; `10` sí. `11` necesita las tres.
- Ola 5: `15`, `16` y `17` son independientes entre sí.

---

## 4. Fichas de change

### OLA 0 — Fundación

---

#### 01 · `setup-backend-foundation`

**Funcionalidad**
Monorepo `/backend` + `/frontend` con estructura feature-first, app FastAPI con CORS y middleware de
rate limiting global, `core/` (`config`, `database`, `security`), Alembic inicializado con las tablas
de identidad y catálogos (`Usuario`, `Rol`, `UsuarioRol`, `RefreshToken`, `EstadoPedido`, `FormaPago`),
script de seed idempotente (4 roles con IDs estables, 6 estados con `es_terminal`, formas de pago,
usuario admin), `BaseRepository[T]` genérico, `UnitOfWork` como context manager async, dependencias
`get_current_user` y `require_role(roles)`, handler global de errores RFC 7807 y validación/sanitización
de inputs.

**Historias de usuario**
`US-000`, `US-000a`, `US-000b`, `US-000d`, `US-068`, `US-074`

**Depende de**
Nada. Es la raíz del grafo.

**Specs que sincroniza**
`backend-core`, `data-model-identity`, `data-seed`, `persistence-patterns`, `api-errors`

**Fuera de alcance**
Endpoints de login/registro (van en `03`), tablas de catálogo de productos y pedidos (las crean `06`–`12`).

---

#### 02 · `setup-frontend-foundation`

**Funcionalidad**
App React + TypeScript (`strict: true`) con Vite, Tailwind con purging, `react-router-dom` con rutas
públicas/privadas declaradas, `QueryClientProvider` con defaults, instancia Axios centralizada
(`VITE_API_URL`) con interceptor de request, y los cuatro stores Zustand tipados (`authStore`,
`cartStore`, `paymentStore`, `uiStore`) con su política de persistencia y selectores por slice.
Sistema de componentes base en `shared/ui` (Button, Input, Modal, Skeleton, Toast).

**Historias de usuario**
`US-000`, `US-000c`, `US-000e`

**Depende de**
Nada en código. Requiere el contrato de `01` (prefijo `/api/v1`, formato de error RFC 7807) para
tipar `shared/api/types` sin retrabajo.

**Specs que sincroniza**
`frontend-core`, `client-state`

**Fuera de alcance**
Refresh con cola de requests y guards de rol (van en `04`), páginas de negocio.

---

### OLA 1 — Identidad y acceso

---

#### 03 · `auth-jwt-rbac`

**Funcionalidad**
Registro con asignación automática de `CLIENT`, login con bcrypt y respuesta indistinguible entre
email inexistente y password incorrecta, access token HS256 de 30 min con `userId/email/roles`,
refresh token opaco de 7 días persistido en `RefreshToken`, rotación con detección de reuso (revoca
todos los tokens del usuario), logout con revocación, `GET /auth/me` para rehidratar sesión, rate
limiting en login (5/15 min) y registro (3/h) con `Retry-After`, enforcement de `require_role` en los
endpoints que ya lo declaran. UI de login y registro con TanStack Form.

**Historias de usuario**
`US-001`, `US-002`, `US-003`, `US-004`, `US-006`, `US-073`

**Depende de**
`01` — necesita `Usuario`/`Rol`/`RefreshToken`, `security.py`, `BaseRepository`, `UoW` y el handler de errores.
`02` — necesita `authStore`, Axios y el router.

**Specs que sincroniza**
`auth`, `rbac`, `rate-limiting`

**Fuera de alcance**
Asignación de roles a otros usuarios (`15`), guards de navegación (`04`), perfil (`05`).

---

#### 04 · `app-shell-role-navigation`

**Funcionalidad**
Layout autenticado (navbar/sidebar) que renderiza opciones según los roles del JWT, guards de ruta
por autenticación y por rol con pantalla 403, interceptor de respuesta con refresh automático
(singleton de refresh en progreso + cola de requests concurrentes que se resuelven tras el refresh),
redirección a login si el refresh también expira, mapeo centralizado de códigos HTTP a mensajes
(400/403/404/429/500) y toasts no bloqueantes. Rehidratación del usuario vía `GET /auth/me`.

**Historias de usuario**
`US-075`, `US-076`, `US-066`, `US-067`

**Depende de**
`03` — sin endpoints de refresh ni `/auth/me` el interceptor no tiene contrato.
`02` — `authStore` y `uiStore` son la fuente de verdad del guard.

**Specs que sincroniza**
`navigation`, `route-guards`, `http-client`

**Fuera de alcance**
Contenido de cada página de rol (cada feature lo aporta en su change).

---

#### 05 · `user-profile`

**Funcionalidad**
`GET /perfil` y `PUT /perfil` (nombre y teléfono; email inmutable como identificador),
`PUT /perfil/password` con verificación de la contraseña actual, invalidación de todos los refresh
tokens al cambiarla y re-login forzado. Página "Mi perfil" con formularios tipados y estado de
ownership derivado del JWT (nunca de un `userId` del request).

**Historias de usuario**
`US-061`, `US-062`, `US-063`

**Depende de**
`03` — reutiliza hashing, `get_current_user` y el ciclo de refresh tokens.
`04` — necesita el shell y los guards para montar la página.

**Specs que sincroniza**
`perfil`

**Fuera de alcance**
Administración de usuarios de terceros (`15`).

---

### OLA 2 — Catálogo

---

#### 06 · `categories-hierarchy`

**Funcionalidad**
CRUD de categorías con `padre_id` autoreferencial y soft delete. `GET /categorias` público que
devuelve el árbol anidado completo resuelto con **CTE recursiva** en PostgreSQL. Validación de ciclos
y de auto-padre antes de persistir. Eliminación bloqueada si hay productos activos asociados o
subcategorías sin reasignar. UI de árbol de categorías para `STOCK`/`ADMIN` y selector jerárquico
reutilizable por el catálogo.

**Historias de usuario**
`US-007`, `US-008`, `US-009`, `US-010`

**Depende de**
`01` — `UoW`, `BaseRepository` y el patrón de soft delete.
`03`/`04` — protección por rol y shell donde vive el panel.

**Specs que sincroniza**
`categorias`

**Fuera de alcance**
Asociación producto↔categoría (`08`), que solo consume este árbol.

---

#### 07 · `ingredients-allergens`

**Funcionalidad**
CRUD de ingredientes con `es_alergeno`, uniquedad de nombre case-insensitive, filtro
`?es_alergeno=true`, paginación y soft delete (un ingrediente dado de baja no se ofrece para nuevas
asociaciones pero permanece en los productos existentes). UI de gestión con badge de alérgeno.

**Historias de usuario**
`US-011`, `US-012`, `US-013`, `US-014`

**Depende de**
`01` — patrones de persistencia.
`03`/`04` — roles `STOCK`/`ADMIN` y shell.

**Specs que sincroniza**
`ingredientes`

**Fuera de alcance**
Asociación producto↔ingrediente y filtrado por alérgenos en el catálogo (`08`).

---

#### 08 · `products-catalog-stock`

**Funcionalidad**
Agregado Producto: `precio_base NUMERIC(10,2)` con `CHECK >= 0`, `stock_cantidad INTEGER >= 0`,
`disponible`, soft delete. Tablas pivote `ProductoCategoria` (con `es_principal`) y
`ProductoIngrediente` (con `es_removible`, que habilita la personalización del pedido).
Endpoints de alta/edición/baja con `require_role(["ADMIN","STOCK"])`, `PATCH /productos/{id}/disponibilidad`
y `PATCH /productos/{id}/stock` con update atómico (`WHERE stock + delta >= 0`) para evitar race
conditions. Catálogo público paginado con filtros por categoría (incluyendo descendientes vía CTE),
búsqueda `ILIKE`, rango de precio, `disponible` y `?excluir_alergenos=1,3,7` con `NOT EXISTS`.
Detalle público que no expone stock exacto (solo disponibilidad). UI: grilla con skeletons y
debounce, filtros, detalle de producto con ingredientes y alérgenos destacados, panel de stock del
Gestor de Stock.

**Historias de usuario**
`US-015`, `US-016`, `US-017`, `US-018`, `US-019`, `US-020`, `US-021`, `US-022`, `US-023`, `US-064`

**Depende de**
`06` y `07` — las pivotes referencian categorías e ingredientes; el árbol y los alérgenos se
consumen en filtros y detalle.
`03`/`04` — RBAC y shell.

**Specs que sincroniza**
`catalogo-productos`, `stock`

**Fuera de alcance**
Decremento/restauración de stock por transición de pedido (RN-FS03/RN-FS05 → `12`).

---

### OLA 3 — Compra del cliente

---

#### 09 · `delivery-addresses`

**Funcionalidad**
CRUD de `DireccionEntrega` con ownership estricto por `userId` del JWT (404 para recursos ajenos),
primera dirección marcada automáticamente como principal, `PATCH /direcciones/{id}/principal` que
desmarca la anterior en la misma transacción, y reasignación al eliminar la principal. UI "Mis
direcciones" con formulario y selección de predeterminada.

**Historias de usuario**
`US-024`, `US-025`, `US-026`, `US-027`, `US-028`

**Depende de**
`03` — `get_current_user` y el modelo `Usuario`.
`04` — shell y guards.

**Specs que sincroniza**
`direcciones`

**Fuera de alcance**
Snapshot de dirección en el pedido (`11`).

---

#### 10 · `shopping-cart`

**Funcionalidad**
Carrito 100% client-side en `cartStore` (Zustand + `persist`): agregar con cantidad, incrementar si
el producto ya está, personalizar exclusiones limitadas a los ingredientes que el producto realmente
tiene, actualizar cantidad (0 = eliminar), eliminar, vaciar con confirmación. Selectores derivados
`totalItems()`/`totalPrice()` con suscripción por slice. UI: botón "agregar", drawer de carrito,
editor de ingredientes excluidos, resumen con subtotales a 2 decimales y estado vacío con link al
catálogo. El carrito sobrevive a refresh, cierre del navegador y logout/login.

**Historias de usuario**
`US-029`, `US-030`, `US-031`, `US-032`, `US-033`, `US-034`

**Depende de**
`08` — el ítem del carrito copia producto, precio e imagen del catálogo, y las exclusiones dependen de
los ingredientes asociados.
`02` — `cartStore` y `uiStore` (estado del drawer).
No requiere backend: no hay endpoint de carrito (RN-CR01).

**Specs que sincroniza**
`carrito`

**Fuera de alcance**
Validación de stock y precios al confirmar (`11`).

---

#### 11 · `orders-creation`

**Funcionalidad**
`POST /pedidos` atómico con `UoW`: valida usuario, ownership de la dirección, forma de pago habilitada,
existencia/disponibilidad de cada producto y stock suficiente con `SELECT ... FOR UPDATE`; genera
`precio_snapshot` y `nombre_snapshot` en `DetallePedido`, `direccion_snapshot` en `Pedido`, calcula
subtotales + `costo_envio` + total, crea el pedido en `PENDIENTE` y el primer registro de
`HistorialEstadoPedido` con `estado_desde = NULL`. `POST /pedidos/validar` para pre-checkout que
devuelve stock insuficiente y **drift de precios** (precio del carrito vs. precio actual) sin escribir
en la base. UI: checkout en pasos (dirección → forma de pago → resumen), confirmación de pedido con
número, resumen y botón "pagar", vaciado del carrito solo tras éxito, y resolución explícita del drift
de precios (aceptar nuevo precio o volver al carrito).

**Historias de usuario**
`US-035`, `US-036`, `US-037`, `US-038`, `US-069`, `US-070`, `US-071`

**Depende de**
`10` — el carrito es la entrada del checkout.
`09` — `direccion_id` y su ownership.
`08` — productos, precios snapshot y stock a validar.
`01` — el `UnitOfWork` es lo que hace que la creación sea atómica (RN-PE01).

**Specs que sincroniza**
`pedidos`, `snapshots`, `pre-checkout`

**Fuera de alcance**
Transiciones posteriores a `PENDIENTE` (`12`), pago (`14`), listados (`13`).

---

### OLA 4 — Ciclo de vida del pedido

---

#### 12 · `order-fsm`

**Funcionalidad**
Máquina de estados en la capa de servicio con mapa explícito de transiciones
(`PENDIENTE→{CONFIRMADO,CANCELADO}`, `CONFIRMADO→{EN_PREP, CANCELADO}`,
`EN_PREP→{EN_CAMINO, CANCELADO}`, `EN_CAMINO→{ENTREGADO}`, terminales sin salida).
`PATCH /pedidos/{id}/estado` que valida transición, estado terminal, rol del actor y motivo
obligatorio al cancelar (RN-FS08 incluye "solo ADMIN desde EN_PREP"); decremento atómico de stock al
confirmar y restauración atómica al cancelar un pedido confirmado, dentro del mismo `UoW` que el
cambio de estado. `GET /pedidos/{id}/historial` append-only ordenado cronológicamente.
`ADMIN` aceptado en todos los endpoints de gestión de pedidos. UI: controles de avance/cancelación
con confirmación y motivo, timeline de estados.

**Historias de usuario**
`US-039`, `US-040`, `US-041`, `US-042`, `US-043`, `US-044`, `US-065`

**Depende de**
`11` — los pedidos existen en `PENDIENTE` con su primer registro de historial.
Es **prerrequisito de `14`**: el webhook no implementa transiciones, solo llama a `avanzar_estado()`.

**Specs que sincroniza**
`pedido-fsm`, `audit-trail`

**Fuera de alcance**
Disparar `PENDIENTE→CONFIRMADO` desde el pago (`14`), listados y paneles (`13`).

---

#### 13 · `order-visibility`

**Funcionalidad**
`GET /pedidos` con alcance por rol (CLIENT ve solo los propios; PEDIDOS/ADMIN ven todos), filtros por
estado y rango de fechas, orden descendente y paginación con total. `GET /pedidos/{id}` con detalle
completo: líneas con snapshots, exclusiones con nombres de ingredientes, dirección snapshot, historial
de estados y pagos asociados; 403 si el pedido no es propio. UI: "Mis pedidos" (listado + detalle +
timeline) y panel del Gestor de Pedidos (tabla filtrable, búsqueda por número/cliente, detalle con
acciones de la FSM).

**Historias de usuario**
`US-049`, `US-050`, `US-051`, `US-052`

**Depende de**
`11` — los pedidos y sus snapshots.
`12` — el historial de estados y las acciones del panel no existen sin la FSM.
`09` — el detalle muestra la dirección snapshot (no la entidad viva).

**Specs que sincroniza**
`pedidos-consulta`

**Fuera de alcance**
Bloque de pago en el detalle (`14` lo agrega).

---

#### 14 · `payments-mercadopago`

**Funcionalidad**
Integración Checkout API / Orders con SDK Python: `POST /pagos/crear` recibe `pedido_id` y token de
tarjeta (nunca datos de tarjeta), genera `idempotency_key` UUID, crea la orden en MercadoPago con
`external_reference` = UUID del pedido y registra `Pago` (`mp_payment_id`, `mp_status`,
`external_reference`, `idempotency_key` UNIQUE). `POST /pagos/webhook` valida origen, responde 200 de
inmediato, **consulta el estado real a MercadoPago** (nunca confía en el payload), ignora duplicados
por `idempotency_key` y solo ante `approved` invoca `avanzar_estado()` (`12`) para
`PENDIENTE→CONFIRMADO` + decremento de stock. `GET /pagos/{pedido_id}` con ownership. Reintento de
pago rechazado generando nueva `idempotency_key` sin crear pedido nuevo. Frontend con
`@mercadopago/sdk-react` (PCI SAQ-A), polling de estado, página de retorno
(`success`/`failure`/`pending`) y reintento.

**Historias de usuario**
`US-045`, `US-046`, `US-047`, `US-048`, `US-072`

**Depende de**
`12` — la confirmación del pedido y el descuento de stock son del dominio FSM; pagos solo orquesta.
`11` — el pedido a pagar.
`13` — la página de retorno y el estado de pago se muestran sobre el detalle del pedido.
`01`/`03` — variables `MP_*`, `UoW` y rol `CLIENT`.

**Specs que sincroniza**
`pagos`, `idempotencia`

**Fuera de alcance**
Reembolsos y conciliación contable.

---

### OLA 5 — Administración

---

#### 15 · `users-admin`

**Funcionalidad**
`GET /admin/usuarios` con búsqueda por nombre/email, filtro por rol y paginación; `PUT /admin/usuarios/{id}`
para editar datos y roles (M2M con UNIQUE compuesta, invalidando refresh tokens del usuario afectado
para forzar un login con los roles nuevos); `PATCH /admin/usuarios/{id}/estado` para activar/desactivar
con bloqueo de login (403 "cuenta desactivada"). Reglas: solo ADMIN asigna roles, un ADMIN no puede
quitarse el rol ADMIN si es el último del sistema, los pedidos históricos del usuario desactivado se
conservan. UI: panel de usuarios con tabla, badges de rol y acciones.

**Historias de usuario**
`US-005`, `US-053`, `US-054`, `US-055`

**Depende de**
`03` — modelo `Usuario`/`UsuarioRol`, `require_role` y ciclo de refresh tokens.
`04` — shell de administración.

**Specs que sincroniza**
`usuarios-admin`

**Fuera de alcance**
Registro y login (`03`), perfil propio (`05`).

---

#### 16 · `metrics-dashboard`

**Funcionalidad**
`GET /admin/metricas/resumen` (ventas del período, pedidos por estado, usuarios registrados, top
productos), `/ventas` con `DATE_TRUNC` por día/semana/mes, `/productos-top` y `/pedidos-por-estado`.
Todas protegidas con `require_role(["ADMIN"])` y con filtro `desde`/`hasta`. Solo cuentan pedidos en
estados que representan venta real (excluye `CANCELADO`). UI: dashboard con KPIs, `LineChart` de
evolución, `BarChart` de ranking y `PieChart` de distribución con recharts, y selector de período.

**Historias de usuario**
`US-056`, `US-057`, `US-058`, `US-059`

**Depende de**
`13` — sin consultas de pedidos no hay datos agregables.
`12` — la definición de estados terminales y de venta válida.
`03` — conteo de usuarios.

**Specs que sincroniza**
`metricas`

**Fuera de alcance**
Exportación de reportes.

---

#### 17 · `system-config`

**Funcionalidad**
`GET`/`PUT /admin/configuracion` sobre tabla key-value (`clave`, `valor`, `actualizado_por_id`,
`actualizado_en`) con auditoría de quién modificó qué. Parámetros operativos (horarios de atención,
zona de entrega, mensajes del sistema, `costo_envio`) aplicados sin reiniciar el proceso. UI de
configuración con validación por tipo de valor.

**Historias de usuario**
`US-060`

**Depende de**
`03`/`04` — solo ADMIN y el shell.
`11` — `costo_envio` se convierte en lectura de configuración; este change ajusta el cálculo que hoy
es constante.

**Specs que sincroniza**
`configuracion`

**Fuera de alcance**
Feature flags de terceros, secretos (siguen en `.env`).

---

### OLA 6 — Entrega

---

#### 18 · `hardening-delivery`

**Funcionalidad**
Suite de tests de los flujos críticos (auth completo, atomicidad de creación de pedido, FSM con
transiciones inválidas y restauración de stock, webhook idempotente) con pytest y cobertura > 60%;
revisión de que ningún service hace `session.commit()` directo; verificación de `alembic upgrade head`
en base vacía + `downgrade -1`; README con setup reproducible en máquina limpia, `.env.example`
completos y tabla de screenshots; despliegue del backend/frontend con URL documentada y pago sandbox
end-to-end.

**Historias de usuario**
Ninguna nueva: cierra los criterios de entrega `CE-01` a `CE-14`.

**Depende de**
Todo el mapa. Es el único change que puede proponerse solo cuando `01`–`17` están archivados.

**Specs que sincroniza**
`entrega` (checklist verificable)

---

## 5. Matriz de dependencias

| Change | Depende de | Por qué |
|--------|------------|---------|
| `01 setup-backend-foundation` | — | Raíz: sin modelos base, UoW ni seed no hay nada |
| `02 setup-frontend-foundation` | — (contrato de `01`) | Necesita el prefijo `/api/v1` y el formato de error para tipar |
| `03 auth-jwt-rbac` | `01`, `02` | Entidades de identidad + stores/router |
| `04 app-shell-role-navigation` | `02`, `03` | Guards sobre `authStore`; refresh contra `/auth/refresh` |
| `05 user-profile` | `03`, `04` | Hashing, tokens y shell |
| `06 categories-hierarchy` | `01`, `03`, `04` | Persistencia, rol `STOCK`, panel |
| `07 ingredients-allergens` | `01`, `03`, `04` | Idem |
| `08 products-catalog-stock` | `06`, `07`, `03`, `04` | Pivotes y filtros por categoría/alérgeno |
| `09 delivery-addresses` | `03`, `04` | Ownership por JWT y shell |
| `10 shopping-cart` | `08`, `02` | Ítem de carrito = producto + ingredientes; store |
| `11 orders-creation` | `10`, `09`, `08`, `01` | Carrito, dirección, precios/stock, UoW |
| `12 order-fsm` | `11` | Solo hay FSM si hay pedidos en `PENDIENTE` |
| `13 order-visibility` | `11`, `12` | Snapshots + historial de estados |
| `14 payments-mercadopago` | `12`, `11`, `13` | Webhook invoca `avanzar_estado()`; retorno usa el detalle |
| `15 users-admin` | `03`, `04` | `UsuarioRol`, RBAC y shell admin |
| `16 metrics-dashboard` | `11`, `12`, `13`, `03` | Agregaciones sobre pedidos y usuarios |
| `17 system-config` | `03`, `04`, `11` | Solo ADMIN; ajusta `costo_envio` |
| `18 hardening-delivery` | `01`–`17` | Verificación integral |

---

## 6. Matriz de trazabilidad US → change

| Épica | US | Change |
|-------|----|--------|
| 00 Infraestructura | US-000, US-000a, US-000b, US-000d, US-068, US-074 | `01 setup-backend-foundation` |
| 00 Infraestructura | US-000, US-000c, US-000e | `02 setup-frontend-foundation` |
| 01 Auth y Autorización | US-001, US-002, US-003, US-004, US-006, US-073 | `03 auth-jwt-rbac` |
| 01 Auth y Autorización | US-005 | `15 users-admin` |
| 02 Navegación y Layout | US-075, US-076, US-066, US-067 | `04 app-shell-role-navigation` |
| 03 Categorías | US-007, US-008, US-009, US-010 | `06 categories-hierarchy` |
| 04 Ingredientes | US-011, US-012, US-013, US-014 | `07 ingredients-allergens` |
| 05 Productos y Catálogo | US-015 … US-023 | `08 products-catalog-stock` |
| 05/16 Catálogo Admin | US-064 | `08 products-catalog-stock` |
| 06 Perfil del Cliente | US-061, US-062, US-063 | `05 user-profile` |
| 07 Direcciones | US-024, US-025, US-026, US-027, US-028 | `09 delivery-addresses` |
| 08 Carrito | US-029, US-030, US-031, US-032, US-033, US-034 | `10 shopping-cart` |
| 09 Pre-Checkout | US-069, US-070 | `11 orders-creation` |
| 10 Creación de Pedidos | US-035, US-036, US-037, US-038 | `11 orders-creation` |
| 11 Pagos MercadoPago | US-045, US-046, US-047, US-048 | `14 payments-mercadopago` |
| 12 FSM de Pedidos | US-039, US-040, US-041, US-042, US-043, US-044 | `12 order-fsm` |
| 12/16 Pedidos Admin | US-065 | `12 order-fsm` |
| 13 Visualización de Pedidos | US-049, US-050, US-051, US-052 | `13 order-visibility` |
| 14 Notificaciones y UX | US-071 | `11 orders-creation` |
| 14 Notificaciones y UX | US-072 | `14 payments-mercadopago` |
| 15 Admin Usuarios | US-053, US-054, US-055 | `15 users-admin` |
| 17 Métricas y Dashboard | US-056, US-057, US-058, US-059 | `16 metrics-dashboard` |
| 18 Configuración | US-060 | `17 system-config` |

**Cobertura: 77/77 historias asignadas.** Ninguna US queda sin change y ningún change queda sin US
salvo `18`, que cierra los criterios de entrega.

---

## 7. Reglas de trabajo

1. **No se propone un change si sus dependencias no están archivadas.** El código de otro change es el
   contexto que el agente lee en `openspec/specs/`; proponer antes es diseñar a ciegas.
2. **Un change, un PR.** Si el diff supera las ~400 líneas sin contar tests ni migraciones, se divide
   antes de abrir el PR, no después de la review.
3. **Las 5 reglas de la FSM son código, no comentarios.** Cualquier cambio en `order-fsm` debe venir con
   test de transición inválida y de restauración de stock.
4. **El ERD solo crece por migración.** Prohibido tocar tablas a mano o reordenar migraciones ya
   aplicadas; `alembic downgrade -1` debe seguir funcionando al cerrar cada change.
5. **Si una US revela una regla de negocio nueva**, primero se actualiza la spec (vía el change) y
   después se implementa. La spec es la que manda.
6. **Los changes de la Ola 5 no bloquean la entrega mínima.** Si el tiempo aprieta, `17` es el primero
   que se cae; `12`, `14` y `18` no son negociables porque son criterios de corrección (`CE-09`,
   `CE-10`, `CE-11`).
