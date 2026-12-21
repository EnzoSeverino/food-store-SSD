# Design

## Context

See `proposal.md` for motivation and `specs/pedido-fsm/spec.md` + `specs/audit-trail/spec.md` for observable requirements. Current state relevant to this change:

- `backend/app/modules/pedidos/model.py` already has `Pedido` (`estado_codigo` FK to `estados_pedido`, `usuario_id`, `total`, `costo_envio`, timestamps), `DetallePedido` (`pedido_id`, `producto_id`, `cantidad`, snapshots) and append-only `HistorialEstadoPedido` (`pedido_id`, `estado_desde` nullable, `estado_nuevo`, `usuario_id` nullable = `SISTEMA`, `motivo`, `created_at` only). The tables and migration `e5f6a7b8c9d0` exist from `11-orders-creation`; no schema change is needed.
- Seed state codes in `backend/app/db/seed.py` are `PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`. The test fixture in `backend/tests/modules/pedidos/conftest.py` mistakenly seeds `EN_PREPARACION`/`ENVIADO`; no test references them yet and the fixture must be aligned with the seed codes before FSM tests rely on them.
- `UnitOfWork` provides `pedidos`, `detalles_pedido`, `historial_estados_pedido`, `productos`, `usuarios` repositories and commits on clean exit / rolls back on exception. `BaseRepository` exposes `get_by_id`, `create`, `update(entity, data)`, `list_all`; `Pedido` has no soft delete.
- `ProductoRepository` has atomic `increment_stock(producto_id, delta)` guarded by `deleted_at IS NULL` and non-negative stock, plus `lock_by_ids` (sorted FOR UPDATE). `Producto` has `stock_cantidad INTEGER CHECK >= 0`, `disponible`, `deleted_at`; `DetallePedido.producto_id` is `ON DELETE RESTRICT`, so referenced product rows always exist.
- `app/modules/pedidos/router.py` exposes `POST ""` and `POST "/validar"`; `POST /pedidos` creates `PENDIENTE` orders with the initial history row. `AuthenticatedUser` carries `id` and `roles`. `require_role([...])` raises `403`; `tokens` with no auth raise `401`. `AppError` subclasses render RFC 7807: `NotFoundError` 404, `ForbiddenError` 403, `InputValidationError` 400 (with `errors`), `ConflictError` 409.
- Frontend: `shared/api/pedidos.ts` has checkout calls/types; `shared/api/index.ts` re-exports them; `shared/ui` provides `Button`, `Input`, `Modal`, `Skeleton`; `features/checkout` and `pages/checkout` show the feature/page pattern; `app/router.tsx` maps `/gestion/pedidos` (nav item for `PEDIDOS`/`ADMIN` in `shared/config/navigation.ts`) to a `PlaceholderPage` and `/pedidos/:pedidoId` to a guarded placeholder for `CLIENT`/`ADMIN`. TanStack Query hooks live in feature `model/` folders; Vitest + Testing Library cover components/pages/router.
- Roadmap/rule conflict resolved: `docs/CHANGES.md` for `12 order-fsm` explicitly includes `EN_PREP -> CANCELADO` and says RN-FS08 includes "solo ADMIN desde EN_PREP", matching RN-FS08/RN-RB08. US-043's acceptance bullet and the API table's "solo ADMIN/PEDIDOS" say otherwise. This design follows RN-FS08/RN-RB08 and the roadmap: cancellation from `EN_PREP` is `ADMIN` only. Cancellation from `PENDIENTE` by the owning `CLIENT` follows RN-FS08 too and is handled through `PATCH /pedidos/{id}/estado`; no separate `DELETE /pedidos/{id}` is added in this change.

## Goals / Non-Goals

**Goals:**
- Add an explicit, testable FSM module and service function `avanzar_estado()` used by both the HTTP endpoint and (later) `14-payments-mercadopago`.
- Enforce transition map, terminal states, per-transition roles, client ownership, mandatory cancellation motive, and automatic-only confirmation.
- Apply atomic stock decrement/restore inside the same Unit of Work, rolling back the whole transition on failure.
- Expose chronological append-only history and reusable frontend FSM controls + timeline, mounted on a minimal `/gestion/pedidos` lookup page.
- Cover all rules with backend and frontend tests.

**Non-Goals:**
- Order list/search/detail endpoints and full "Mis pedidos"/panel pages (`13-order-visibility`); `13` will replace the minimal lookup with the real list/detail and reuse the FSM/timeline components.
- Payment creation, webhook, `Pago` records or calling `avanzar_estado()` from payments (`14-payments-mercadopago`). Only the system entry point is provided.
- A `DELETE /api/v1/pedidos/{id}` shortcut, order editing, refunds, or notifications.
- Database schema/migration changes; no history update/delete paths.
- Changing staff stock endpoints or the order creation contract.

## Decisions

### 1. FSM as a pure policy module

- Create `backend/app/modules/pedidos/fsm.py` with no DB imports:
  - `TRANSICIONES: dict[str, frozenset[str]]` = `PENDIENTE -> {CONFIRMADO, CANCELADO}`, `CONFIRMADO -> {EN_PREP, CANCELADO}`, `EN_PREP -> {EN_CAMINO, CANCELADO}`, `EN_CAMINO -> {ENTREGADO}`, `ENTREGADO -> set()`, `CANCELADO -> set()`.
  - `TRANSICION_SISTEMA = ("PENDIENTE", "CONFIRMADO")`.
  - `ROLES_POR_TRANSICION`: `(PENDIENTE, CANCELADO) -> {CLIENT, PEDIDOS, ADMIN}`, `(CONFIRMADO, EN_PREP) -> {PEDIDOS, ADMIN}`, `(CONFIRMADO, CANCELADO) -> {PEDIDOS, ADMIN}`, `(EN_PREP, EN_CAMINO) -> {PEDIDOS, ADMIN}`, `(EN_PREP, CANCELADO) -> {ADMIN}`, `(EN_CAMINO, ENTREGADO) -> {PEDIDOS, ADMIN}`.
  - Helpers: `es_terminal(estado)`, `es_transicion_valida(actual, nuevo)` (membership only), `roles_permitidos(actual, nuevo)`.
- Rationale: the transition map and role matrix are business rules referenced by tests and future changes; keeping them free of SQLModel/UoW makes them trivially unit-testable and ensures "the 5 FSM rules are code, not comments".
- Alternative: inline dictionaries in `service.py` — rejected because both the router tests and `14` need to import the policy without service side effects.

### 2. `avanzar_estado()` contract and error order

Signature in `backend/app/modules/pedidos/service.py`:

```python
async def avanzar_estado(
    uow: UnitOfWork,
    *,
    pedido_id: int,
    nuevo_estado: str,
    actor: AuthenticatedUser | None,
    motivo: str | None = None,
) -> dict:
```

- `actor is None` means `SISTEMA`. System path accepts only `TRANSICION_SISTEMA` (`PENDIENTE -> CONFIRMADO`); any other request raises `ConflictError` (409). System transitions write `usuario_id = NULL`.
- Manual path (`actor` provided) validation order:
  1. Lock the order row with `PedidoRepository.get_by_id_for_update(pedido_id)`; `None` → `NotFoundError` (404). Locking serializes concurrent transitions on the same order and prevents double decrement/restore.
  2. Normalize `nuevo_estado` (trim/uppercase) and `motivo`.
  3. If `(estado_actual, nuevo_estado)` is not in `TRANSICIONES[estado_actual]` (including any transition from a terminal state) → `ConflictError` (409).
  4. If `(estado_actual, nuevo_estado) == ("PENDIENTE", "CONFIRMADO")` for a manual actor → `ConflictError` (409, RN-FS02 automatic only).
  5. Role/ownership: allowed = `ROLES_POR_TRANSICION[(actual, nuevo)]`; if `actor.roles` has no intersection → `ForbiddenError` (403). If the effective intersection is only `CLIENT`, require `pedido.usuario_id == actor.id`, else `ForbiddenError` (403).
  6. If `nuevo_estado == "CANCELADO"` and normalized motive is empty → `InputValidationError` (400) with field error `{"field": "motivo", "message": ...}` (RN-FS05). Blank motive on non-cancel transitions normalizes to `None`.
  7. Stock effects (section 3).
  8. Update `Pedido.estado_codigo` via `uow.pedidos.update(pedido, {"estado_codigo": nuevo_estado})`, then insert one `HistorialEstadoPedido(pedido_id, estado_desde=actual, estado_nuevo=nuevo, usuario_id=actor.id if actor else None, motivo=motivo_normalizado)` via `historial_estados_pedido.create(...)`. No commits in the service.
  9. Return `PedidoEstadoResponse` fields (`id`, `estado_codigo`, `total`, `created_at`, `updated_at`).
- Rationale for codes: invalid/terminal transitions and manual confirmation are well-formed requests conflicting with current state → `409`; lack of role/ownership → `403`; missing motive/unknown payload → `400`; missing order → `404`. Alternative: `400` for invalid transitions — rejected for consistency with existing order conflicts (`409` in creation/stock) and to separate schema errors from state conflicts.
- Alternative: separate service for system confirmation (`confirmar_por_pago`) — rejected; the roadmap says the webhook only calls `avanzar_estado()`, and the single function keeps transition + history + stock in one path. A thin wrapper in `14` can call `avanzar_estado(..., actor=None)`.

### 3. Atomic stock adjustment for order transitions

- Add `ProductoRepository.adjust_stock_for_order(producto_id: int, delta: int) -> Producto | None`:
  - `UPDATE productos SET stock_cantidad = stock_cantidad + :delta, updated_at = now() WHERE id = :id AND stock_cantidad + :delta >= 0 RETURNING *` with `populate_existing` (mirrors `increment_stock`, but without the `deleted_at IS NULL` filter).
  - Rationale: order lines reference products via `ON DELETE RESTRICT`; stock is inventory even if the product was soft-deleted after the order was created. `increment_stock`'s active-only guard belongs to staff stock endpoints and must not change. Alternative: reuse `increment_stock` — rejected because confirming/cancelling an order would fail after a product soft delete.
- `_adjust_order_stock(uow, pedido_id, sign)` loads `DetallePedido` rows via `DetallePedidoRepository.list_by_pedido(pedido_id)`, aggregates `cantidad` per `producto_id`, iterates `sorted(producto_ids)` (deadlock-safe order) and calls `adjust_stock_for_order(producto_id, sign * cantidad)`:
  - `PENDIENTE -> CONFIRMADO`: `sign = -1`. On `None`, read the product (including soft-deleted) for its name/stock and raise `ConflictError` (409) with product name, required quantity and available stock. Any earlier decrement in the same transaction is rolled back by the UoW context when the error bubbles (RN-FS04); the order remains `PENDIENTE` and no history row is written (history is inserted after stock succeeds).
  - `CONFIRMADO -> CANCELADO` and `EN_PREP -> CANCELADO`: `sign = +1` (restore; RN-FS05). Positive delta cannot violate the non-negative guard; if the row is unexpectedly missing, raise `ConflictError` and roll back.
  - Cancellation from `PENDIENTE`: no stock change (never decremented).
- Ordering inside the transaction: update stock before updating `Pedido` and inserting history; if either later write fails, UoW rolls back everything. Alternative: persist state first then adjust stock — either works under one transaction, but stock-first means the only expected business failure (`409`) happens before mutating the order object.

### 4. Repository additions

- `PedidoRepository.get_by_id_for_update(pedido_id)`: `select(Pedido).where(Pedido.id == pedido_id).with_for_update()` returning one or `None`.
- `DetallePedidoRepository.list_by_pedido(pedido_id)`: `select(DetallePedido).where(DetallePedido.pedido_id == pedido_id).order_by(DetallePedido.id)`.
- `HistorialEstadoPedidoRepository.list_by_pedido(pedido_id)`: `select(HistorialEstadoPedido).where(...).order_by(HistorialEstadoPedido.created_at.asc(), HistorialEstadoPedido.id.asc())`. Only creation and reads exist; no update/delete methods are added (RN-03/RN-DA05).

### 5. History endpoint and actor naming

- `GET /api/v1/pedidos/{id}/historial` in `pedidos/router.py` with `require_role(["CLIENT", "PEDIDOS", "ADMIN"])` and one `UnitOfWork` per request.
- `obtener_historial(uow, pedido_id, actor)`:
  1. `pedido = await uow.pedidos.get_by_id(pedido_id)`; `None` → `404`.
  2. If actor has neither `PEDIDOS` nor `ADMIN`, it must be a `CLIENT` owner (`pedido.usuario_id == actor.id`), otherwise `403` (US-050 convention; including clients who own no order). `STOCK` is rejected by the router guard.
  3. Load ordered rows. Collect distinct non-null `usuario_id`s and load users with `uow.usuarios.get_by_id(uid, incluir_eliminados=True)` (users are soft-deleted, not removed). Build `actor`: `"SISTEMA"` when `usuario_id is None`; otherwise `f"{usuario.nombre} {usuario.apellido}".strip()` (email fallback if the row is unexpectedly absent).
  4. Return `HistorialRead` list: `{id, pedido_id, estado_desde, estado_nuevo, usuario_id, actor, motivo, created_at}`.
- Rationale for `actor` string: US-044 asks for "usuario/sistema"; exposing both `usuario_id` and a display-ready `actor` keeps `SISTEMA` unambiguous and avoids leaking emails. Alternative: add a `usuario_nombre` column/denormalize — rejected; join at read time keeps history append-only and normalized.

### 6. Schemas

- `AvanzarEstadoRequest(BaseSchema)`: `nuevo_estado: Literal["PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO", "CANCELADO"]` (trimmed/uppercased before validation is handled by `SanitizedStr` + service normalization; schema-level unknown codes → `400`), `motivo: SanitizedStr | None = Field(default=None, max_length=500)`. `BaseSchema` forbids unknown fields → `400`.
- `PedidoEstadoResponse(BaseSchema)`: `id`, `estado_codigo`, `total` (Decimal serialized two decimals like `PedidoCreateResponse`), `created_at`, `updated_at`.
- `HistorialRead(BaseSchema)`: fields in section 5 with `created_at: datetime`, `estado_desde: str | None`, `usuario_id: int | None`, `actor: str`.
- Note: normalization of `nuevo_estado` should not break the literal check; use `SanitizedStr` in the request and normalize in the service/schema validator (or type as plain `SanitizedStr` and validate against state set to return a field error). Prefer `Literal` with `field_validator(mode="before")` to trim/uppercase so `" en_prep "` works consistently with `forma_pago_codigo`.

### 7. Frontend API, FSM feature and minimal management page

- `frontend/src/shared/api/pedidos.ts`:
  - `EstadoPedidoCodigo` union; `HistorialEstadoPedido` (`id`, `pedido_id`, `estado_desde`, `estado_nuevo`, `usuario_id`, `actor`, `motivo`, `created_at`); `AvanzarEstadoPayload` (`nuevo_estado`, `motivo?`); `PedidoEstadoResponse` (`id`, `estado_codigo`, `total`, `created_at`, `updated_at`).
  - `obtenerHistorial(pedidoId)` → `GET /pedidos/${pedidoId}/historial`; `avanzarEstado(pedidoId, payload)` → `PATCH /pedidos/${pedidoId}/estado`. Export from `shared/api/index.ts`.
- New feature `frontend/src/features/order-fsm/`:
  - `model/fsm.ts`: `ESTADO_LABELS` (Spanish labels: Pendiente, Confirmado, En preparación, En camino, Entregado, Cancelado), `currentStateFromHistory(history)` (last entry's `estado_nuevo`; fallback `PENDIENTE`), `advanceActionFor(estado, roles)` returning `{ nuevoEstado, label }` only for allowed transitions/roles (`CONFIRMADO -> EN_PREP` "Iniciar preparación", `EN_PREP -> EN_CAMINO` "Marcar en camino", `EN_CAMINO -> ENTREGADO` "Marcar entregado"), `canCancel(estado, roles)` (PENDIENTE for PEDIDOS/ADMIN; CONFIRMADO PEDIDOS/ADMIN; EN_PREP ADMIN only), and `nextStatusOptions` helpers for tests. PENDIENTE never offers manual confirmation. Pure and unit-tested.
  - `model/use-order-fsm.ts`: `useOrderHistory(pedidoId: number | null)` (`useQuery` key `['pedidos', pedidoId, 'historial']`, enabled when id is non-null), `useAvanzarEstado(pedidoId)` (`useMutation`, invalidates `['pedidos', pedidoId, 'historial']` on success), and types re-exported.
  - `ui/OrderHistoryTimeline.tsx`: ordered list (`aria-label="Historial de estados"`) with each row showing `estado_desde ?? 'Inicio' -> estado_nuevo` (labels), localized timestamp, actor (`SISTEMA` or user) and `motivo` when present; accepts `loading`/`error` props or renders skeleton/alert.
  - `ui/OrderStateActions.tsx`: given `pedidoId`, `estadoActual`, `roles`, renders the advance action(s) and cancel action from `fsm.ts`. Advance opens a confirmation `Modal` ("Confirmar cambio a ...", Confirmar/Volver) and sends `PATCH` only on confirm. Cancel opens a confirmation `Modal` with a required `motivo` textarea; submit is disabled while trimmed motive is empty or mutation is pending; API errors are shown inside the modal (`errorMessageFor`) without closing; success closes the modal and lets the history query refresh. No request is sent for blank motive.
  - `features/order-fsm/index.ts` exports components/hooks/helpers.
- New page `frontend/src/pages/gestion-pedidos/ui/GestionPedidosPage.tsx` and export in `pages/gestion-pedidos/index.ts`:
  - Heading "Panel de Pedidos", a numeric "Número de pedido" `Input` and "Buscar" button; invalid/empty id shows a field message and sends nothing.
  - When an id is loaded: `useOrderHistory(id)`; loading skeleton; error alert from `ApiError`; success derives `estadoActual`, shows current state badge, `OrderStateActions` (using `authStore` roles) and `OrderHistoryTimeline`. Because the history always starts with the creation row, no `GET /pedidos/{id}` detail endpoint is needed for this slice.
  - Wire in `app/router.tsx` `routeElement()` for `/gestion/pedidos` → `<GestionPedidosPage />` (existing `PEDIDOS`/`ADMIN` route guard from navigation stays). `13` replaces the lookup with the tabular panel and detail page and reuses `OrderHistoryTimeline`/`OrderStateActions`.
- Rationale for minimal lookup page: the roadmap binds `12` to UI controls + timeline while `13` owns lists/detail endpoints/pages; mounting the components on the already-guarded `/gestion/pedidos` route makes the acceptance criteria observable now without inventing `GET /pedidos` endpoints. Alternative: leave components unrendered until `13` — rejected because UI behavior would not be verifiable in this change.

### 8. Tests and fixtures

- Fix `backend/tests/modules/pedidos/conftest.py` `ESTADOS_PEDIDO` to `EN_PREP` / `EN_CAMINO` matching `seed.py`; add helpers to create an order (via `POST /pedidos` or directly with `Pedido`/`DetallePedido`/`HistorialEstadoPedido`) and to append transitions for setup. Existing `11` tests only use `PENDIENTE`, so the fixture correction is safe.
- Backend tests (`backend/tests/modules/pedidos/`):
  - `test_order_fsm.py` (pure policy): full transition map, terminal sets, role matrix per transition.
  - `test_order_fsm_service.py` / route tests: valid sequential advance to `ENTREGADO`; skipped/backward/terminal → `409`; manual `PENDIENTE -> CONFIRMADO` by PEDIDOS/ADMIN/CLIENT → `409` with no state/history change; unknown payload/state/unknown field → `400`; missing order → `404`; `401` unauth; `403` for STOCK; `403` PEDIDOS cancel from EN_PREP; `201`/`200` ADMIN parity; client cancels own PENDIENTE; client non-owner → `403`; client advance → `403`; missing/blank motive → `400`; motive stored; stock decrement aggregated per product (including duplicate lines) on confirmation; insufficient stock → `409`, order still `PENDIENTE`, no history row, no stock changed (RN-FS04); restore stock on cancel from CONFIRMADO and EN_PREP; cancel from PENDIENTE leaves stock; soft-deleted product stock still adjusted (no error); system path confirms PENDIENTE → CONFIRMADO with `usuario_id NULL` and decrements once; system path rejects `EN_PREP`/other states; history rows append-only (count increments by one on success, unchanged on failures).
  - History endpoint tests: chronological order (initial row `estado_desde NULL` first, then transitions ordered by `created_at`/id); fields/actor (`SISTEMA` vs user display name); motive on cancellation; `404` unknown order; `401`; `403` non-owner CLIENT; `403` STOCK; `200` PEDIDOS/ADMIN on any order; `200` owner CLIENT.
- Frontend tests: extend `shared/api/pedidos.test.ts` for `obtenerHistorial`/`avanzarEstado` paths/payloads; `features/order-fsm/model/fsm.test.ts` for actions per role/state; `OrderHistoryTimeline.test.tsx` for ordering/actor/motive/loading/error; `OrderStateActions.test.tsx` for advance confirmation, cancel modal motive validation/disabled state, error retention, success/refresh; `pages/gestion-pedidos/ui/GestionPedidosPage.test.tsx` for lookup validation, loading/error/loaded states, state badge and component rendering; `app/router.test.tsx` for `/gestion/pedidos` role access (PEDIDOS/ADMIN allowed, CLIENT 403) and no placeholder heading.
- Verification: backend pytest with `TEST_DATABASE_URL`, frontend `npm test`, `npm run typecheck`, `npm run build`, `openspec validate 12-order-fsm --strict`.

## Risks / Trade-offs

- [Stock decrement on confirmation can fail for orders created earlier when stock dropped below the ordered quantity] → Return `409` naming product and available stock; UoW rolls back the whole confirmation and the order remains `PENDIENTE`; tests cover no history/state/stock residue.
- [Soft-deleted products referenced by order lines] → `adjust_stock_for_order` intentionally ignores `deleted_at` (FK `ON DELETE RESTRICT` guarantees the row exists); staff stock endpoints keep their active-only guard and tests.
- [Concurrent transitions on the same order] → `SELECT ... FOR UPDATE` on the order serializes them; second request sees the new state and fails the map check with `409`.
- [Concurrent stock changes during confirmation] → conditional `UPDATE ... WHERE stock_cantidad + delta >= 0` prevents negative stock; sorted product ids avoid deadlocks between orders.
- [US-043 acceptance vs RN-FS08/RN-RB08 on cancelling `EN_PREP`] → Follow RN-FS08/RN-RB08 and the change roadmap (ADMIN only); documented here, and tests pin the behavior. If the course later clarifies differently, only `ROLES_POR_TRANSICION` changes.
- [Forbidden vs not-found leaks order existence for client requests] → Missing order returns `404`; existing order owned by another user returns `403`, matching US-050 and the upcoming `13` visibility rule. Alternative: `404` for both (as in addresses) — rejected for consistency with order access rules.
- [Minimal `/gestion/pedidos` lookup page is a temporary UX] → `13-order-visibility` replaces the input with a filterable table/detail and reuses the exported FSM/timeline components; no extra backend endpoint is added now.
- [History `actor` name depends on live user rows] → `usuario_id` is always included; display name is resolved at read time with email fallback and `"SISTEMA"` for null ids. Users are soft-deleted, so history attribution survives.

## Migration Plan

- No database migration: tables, FKs and seed states already exist. Deploy backend first (new `PATCH /pedidos/{id}/estado` and `GET /pedidos/{id}/historial`; existing creation/checkout unaffected), then frontend. Rollback is a code revert; existing orders, stock and append-only history remain valid, and no schema downgrade is required.
