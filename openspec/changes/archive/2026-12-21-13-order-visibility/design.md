# Design

## Context

See `proposal.md` for motivation and `specs/pedidos-consulta/spec.md` for the observable contract. Current state relevant to this change:

- `backend/app/modules/pedidos/model.py` has `Pedido` (`usuario_id`, `estado_codigo`, `forma_pago_codigo`, `direccion_snapshot`, `notas`, `costo_envio`, `total`, timestamps), `DetallePedido` (`nombre_snapshot`, `precio_snapshot`, `cantidad`, `personalizacion INTEGER[]`, `nota`) and append-only `HistorialEstadoPedido`. There is no `subtotal` column on `Pedido`, and no `Pago` table yet (it belongs to `14-payments-mercadopago`).
- `backend/app/modules/pedidos/repository.py` exposes `PedidoRepository.get_by_id_for_update`, `DetallePedidoRepository.list_by_pedido`, and `HistorialEstadoPedidoRepository.list_by_pedido`; `service.py` already has order creation, `avanzar_estado`, `obtener_historial` (with actor name resolution) and `validar_pedido`. `router.py` only has `POST /pedidos`, `POST /pedidos/validar`, `GET /pedidos/{id}/historial` and `PATCH /pedidos/{id}/estado`.
- Existing API pagination convention is `skip`/`limit` with `{ items, total, skip, limit }` (`app/shared/pagination.py`, `productos` endpoints). Query validation failures are rendered as RFC 7807 `400` by the global handlers; `require_role([...])` returns `403` and missing/invalid tokens return `401`.
- `Usuario` is soft-deletable; order rows reference users with `ON DELETE RESTRICT`, and `obtener_historial` already loads users with `incluir_eliminados=True`. `Ingrediente` is also soft-deletable, while `DetallePedido.personalizacion` stores only ingredient IDs.
- Frontend: `shared/api/pedidos.ts` has creation/validation/FSM/history calls and types. `features/order-fsm` provides `OrderStateActions`, `OrderHistoryTimeline`, `useOrderHistory` and `useAvanzarEstado`; `useAvanzarEstado` currently invalidates only `['pedidos', pedidoId, 'historial']`. `pages/gestion-pedidos` is a minimal lookup-by-id screen; `/pedidos` and `/pedidos/:pedidoId` are placeholders in `app/router.tsx`; `/gestion/pedidos` is already guarded for `PEDIDOS`/`ADMIN` and `/pedidos` + `/pedidos/:pedidoId` for `CLIENT`/`ADMIN`.
- A prior project decision deferred checkout-confirmation persistence to this change: `pages/checkout` currently keeps the created order only in component state, so navigating to the detail/payment routes and returning or refreshing `/checkout` loses the confirmation screen. This change persists only the created order id for the session and rehydrates the confirmation from the new detail endpoint instead of persisting a stale full snapshot.
- Roadmap/doc conflicts resolved in this design:
  - Roadmap and Integrador define role-scoped `GET /pedidos` / `GET /pedidos/{id}`; US-051/US-052 technical notes mention `/api/admin/pedidos`. This change follows the roadmap/Integrador single role-scoped route set and does not add an admin alias.
  - US-050/US-052 acceptance mentions payment status, but the roadmap explicitly leaves the payment block in the detail to `14-payments-mercadopago` and the `Pago` table does not exist yet. `13` exposes no payment records/status; `14` will extend the detail response and UI.
  - Legacy stories mention `page=1&limit=10`; the project's established pagination and RN-DA07 use `skip`/`limit` with total. This change uses `skip`/`limit`.

## Goals / Non-Goals

**Goals:**
- Provide role-scoped, paginated, filterable/searchable order listing through `GET /api/v1/pedidos`.
- Provide full order detail through `GET /api/v1/pedidos/{id}` with snapshots, resolved exclusion names, address snapshot, client data, totals and history, enforcing ownership/role rules.
- Replace the client order placeholders with a real list and detail/timeline UI.
- Turn `/gestion/pedidos` into a filterable table with inline detail, FSM actions and timeline, reusing existing FSM/timeline components.
- Rehydrate the checkout confirmation from the canonical order detail after refresh/revisit by persisting only the created order id for the session.
- Keep changes isolated from order creation/FSM/history contracts and avoid a database migration.

**Non-Goals:**
- Payment records, payment status, or the payment block in order detail (`14-payments-mercadopago`).
- Order editing, deletion, refunds, notifications, or new FSM transitions.
- An admin-specific `/api/admin/pedidos` alias or changes to `/pedidos/{id}/historial`.
- Database schema or migration changes.
- Client-side order cancellation actions on the client detail page (existing `PATCH /pedidos/{id}/estado` and management FSM UI remain the only transition UI).

## Decisions

### 1. Single role-scoped order endpoint set

- Add `GET /api/v1/pedidos` and `GET /api/v1/pedidos/{id}` to `app/modules/pedidos/router.py`, both guarded by `require_role(["CLIENT", "PEDIDOS", "ADMIN"])`.
- Scope resolution is centralized in the service: if actor roles intersect `{"PEDIDOS", "ADMIN"}` the scope is all orders; otherwise a `CLIENT` gets `usuario_id == actor.id`. `STOCK` is rejected by the router guard (`403`). Both endpoints use the same helper for ownership/role checks so list and detail cannot diverge.
- Rationale: matches `docs/CHANGES.md` and the Integrador API table, reuses existing RBAC/ownership conventions from `GET /pedidos/{id}/historial`, and avoids duplicating endpoints for client vs management. Alternative: `/api/admin/pedidos` endpoints per US notes — rejected because it contradicts the roadmap/Integrador and would duplicate scope/filter logic.

### 2. Listing query, pagination and filters

- Extend `PedidoRepository` with a `list_visible(...)` method returning a `Page`-style result (items + total + skip + limit) built from SQLAlchemy queries. It accepts `usuario_id: int | None` (`None` = all orders), `estado`, `desde`, `hasta`, `busqueda`, `skip`, `limit`.
- Query shape:
  - Select `Pedido` plus `Usuario.nombre`, `Usuario.apellido`, and a correlated scalar subquery for `cantidad_items = COALESCE(SUM(DetallePedido.cantidad), 0)` filtered by `DetallePedido.pedido_id == Pedido.id`.
  - Join `Usuario` on `Pedido.usuario_id == Usuario.id` without a `deleted_at` filter so historical orders of soft-deleted users remain listable and searchable.
  - Apply scope filter (`Pedido.usuario_id == usuario_id` when scoped), `Pedido.estado_codigo == estado`, date bounds, and search before ordering/pagination.
  - Order by `Pedido.created_at.desc(), Pedido.id.desc()`.
  - Count query applies the same filters (without order/limit); `total` is the filtered count, and `skip`/`limit` are echoed.
- Query parameters in the router: `skip: int = Query(0, ge=0)`, `limit: int = Query(20, ge=1, le=100)`, `estado: EstadoPedidoCodigo | None`, `desde: date | None`, `hasta: date | None`, `busqueda: str | None = Query(default=None, max_length=100)`. FastAPI/Pydantic validation maps invalid state/date/pagination to the existing `400` RFC 7807 response.
- Date semantics: `desde`/`hasta` are ISO dates interpreted in UTC; `desde` maps to `desde 00:00:00+00:00` inclusive and `hasta` to `(hasta + 1 day) 00:00:00+00:00` exclusive. If both are present and `desde > hasta`, raise `InputValidationError` (`400`, field `hasta`). Rationale: avoids off-by-one boundary bugs and makes tests deterministic; documented as UTC.
- Search semantics: trim `busqueda`; blank is ignored. If the term matches `^\d+$`, match `Pedido.id == int(term)`; otherwise match case-insensitive literal substring against `Usuario.nombre`, `Usuario.apellido`, or `Usuario.nombre || ' ' || Usuario.apellido` with LIKE wildcards escaped (reuse/duplicate the escape approach from `productos/repository.py`). Search is always combined with role scope, so a client cannot widen scope.
- Response item fields: `id`, `estado_codigo`, `total` (two-decimal serialization), `created_at`, `cantidad_items`, `cliente_nombre` (`f"{nombre} {apellido}".strip()` with email fallback if blank). `cliente_nombre` is included uniformly for clients and managers; it only repeats the caller's own name for clients.
- Rationale for `skip`/`limit`: existing `Page` contract and frontend query conventions; avoids introducing a second pagination style. Alternative: `page`/`limit` from legacy stories — rejected; can be adapted in the frontend by converting page to skip if ever required.

### 3. Detail composition and authorization

- Add `obtener_pedido(uow, pedido_id, actor)` in `service.py`:
  1. Load the order via `uow.pedidos.get_by_id(pedido_id)`; `None` → `NotFoundError` (`404`).
  2. Authorize: manager roles (`PEDIDOS`/`ADMIN`) may read any order; otherwise `CLIENT` must own it (`pedido.usuario_id == actor.id`) else `ForbiddenError` (`403`); any other role gets `403`.
  3. Load lines with `uow.detalles_pedido.list_by_pedido(pedido_id)`.
  4. Batch-load ingredient names for all IDs appearing in `personalizacion` arrays via a `select(Ingrediente.id, Ingrediente.nombre).where(Ingrediente.id.in_(ids))` including soft-deleted ingredients (no `deleted_at` filter). Preserve the stored ID order from each line's `personalizacion`; if an ID is unexpectedly absent, use a deterministic fallback label (`Ingrediente {id}`) without failing the request.
  5. Build each line response with `producto_id`, `nombre_snapshot`, `precio_snapshot` (two decimals), `cantidad`, `personalizacion` (list of IDs), `exclusiones` (`[{ ingrediente_id, nombre }]`), `nota`, and `subtotal = money(precio_snapshot * cantidad)`.
  6. Compute `subtotal = money(sum(line subtotals))`; return stored `costo_envio` and `total` from `Pedido` (never recompute from live product prices). Return stored `direccion_snapshot` via the existing `DireccionSnapshot` schema.
  7. Load the owner via `uow.usuarios.get_by_id(pedido.usuario_id, incluir_eliminados=True)` and return `cliente = { id, nombre, apellido, email }`.
  8. Load chronological history and actor names using a refactored shared helper extracted from `obtener_historial` (same ordering `created_at ASC, id ASC`, same `SISTEMA`/user display-name resolution) so `GET /pedidos/{id}` and `GET /pedidos/{id}/historial` never diverge.
- Response schema `PedidoDetailResponse`: `id`, `estado_codigo`, `forma_pago_codigo`, `notas`, `direccion_snapshot`, `cliente`, `items`, `historial`, `subtotal`, `costo_envio`, `total`, `created_at`, `updated_at`. No payment fields in this change; `14` will add them additively.
- Rationale: `Pedido` has no subtotal column, so totals must be derived from immutable snapshot lines; ingredient names are resolved at read time because only IDs are snapshotted, and `es_eliminado` soft-deleted ingredients must remain readable. Alternative: snapshot ingredient names in a new column/table — rejected; requires a migration and changes order-creation data model, while the spec only requires names to remain resolvable after soft delete.
- No database migration is needed; existing indexes on `pedidos.usuario_id`, `pedidos.estado_codigo`, `pedidos.created_at`, `detalles_pedido.pedido_id` support the list/filter/detail queries at the current scale.

### 4. Backend schemas and route order

- Add to `pedidos/schemas.py`: `PedidoListItem`, `PedidoListResponse`, `ExclusionIngredienteRead`, `DetallePedidoDetailRead`, `ClientePedidoRead`, `PedidoDetailResponse`; reuse existing `DireccionSnapshot`, `HistorialRead`, `money`/`serialize_money` helpers and existing `EstadoPedidoCodigo`.
- Keep `PedidoCreateResponse` and existing order-creation/history/FSM schemas unchanged.
- In `router.py`, declare `GET ""` and `GET "/{pedido_id}"` alongside existing routes. `GET /pedidos/{id}` is distinct from `GET /pedidos/{id}/historial` by path segments; literal POST routes remain unaffected. Both list and detail use one `UnitOfWork` per request and return Pydantic response models.
- Note for tests: the existing `tests/modules/pedidos/conftest.py` `create_order` helper stores `direccion_snapshot["direccion_id"] = None`; if detail response reuses `DireccionSnapshot` (`direccion_id: int`), align the fixture with a valid integer snapshot id or otherwise make the fixture snapshot conform, without changing production creation behavior.

### 5. Frontend API and state boundaries

- `frontend/src/shared/api/pedidos.ts`:
  - Add types: `PedidoListParams` (`skip?`, `limit?`, `estado?`, `desde?`, `hasta?`, `busqueda?`), `PedidoListItem`, `PedidoListResponse`, `ExclusionIngrediente`, `PedidoItemDetail` (includes `personalizacion`, `exclusiones`, `nota`, `subtotal`), `PedidoCliente`, `PedidoDetailResponse`.
  - Add `getPedidos(params)` → `GET /pedidos` with axios `params` (omit undefined), and `getPedido(pedidoId)` → `GET /pedidos/${pedidoId}`.
  - Re-export new functions/types from `shared/api/index.ts`. Keep existing creation/validation/history/FSM functions and types unchanged.
- New feature `frontend/src/features/order-visibility/` (no cross-feature imports from `order-fsm`):
  - `model/use-orders.ts`: query keys `pedidosListQueryKey(params) => ['pedidos', 'list', params]` and `pedidoDetailQueryKey(id) => ['pedidos', 'detail', id]`; `usePedidos(params)` (`keepPreviousData`) and `usePedidoDetail(id)` (enabled for positive integer id).
  - `model/format.ts`: `formatOrderDate`/`formatOrderStatus` helpers if needed.
  - `ui/PedidoEstadoBadge.tsx`: renders the localized state label.
  - `ui/PedidoDetailView.tsx`: presentational detail view (order number, state badge, client when provided, snapshot items with quantities/prices/subtotals/exclusion names/notes, address snapshot, totals, payment method, notes). Accepts `detail`, and optionally `showClient`; does not import FSM actions/timeline. Pages compose timeline/actions around it.
  - `index.ts`: public exports.
- Extract `ESTADO_LABELS` into `frontend/src/shared/lib/order-status.ts`; `features/order-fsm/model/fsm.ts` imports and re-exports it so existing imports (`@/features/order-fsm`) keep working, while `order-visibility` uses the shared module without crossing feature boundaries.
- Update `features/order-fsm/model/use-order-fsm.ts` `useAvanzarEstado` `onSuccess` to invalidate the `['pedidos']` query-key prefix (instead of only `['pedidos', pedidoId, 'historial']`), so detail and list queries in the new feature refresh after a transition. Update the existing hook test to match. Alternative: invalidate only history and manually refresh in pages — rejected because detail/list would go stale after FSM actions.

### 6. Frontend pages and routing

- `frontend/src/pages/pedidos/` (new):
  - `ui/PedidosPage.tsx`: heading "Mis pedidos"; state filter (`Todos` + `ESTADO_LABELS` values), pagination (`skip`/`limit`, page size e.g. 10), list/cards or table with order number link to `/pedidos/${id}`, date, state badge, total, `cantidad_items`; loading skeleton, error alert, empty state. Uses `usePedidos({ skip, limit, estado })`; resets `skip` when the state filter changes.
  - `ui/PedidoDetallePage.tsx`: reads `pedidoId` from `useParams`, validates positive integer, uses `usePedidoDetail`; renders `PedidoDetailView` plus `OrderHistoryTimeline` with `history={detail.historial}` (no extra history call needed); loading/error/404-403 states; does not render `OrderStateActions`.
  - `index.ts` exports both.
- `frontend/src/pages/gestion-pedidos/ui/GestionPedidosPage.tsx` (rework):
  - Keep the page on `/gestion/pedidos` (preserves existing `pedido-fsm` UI scenarios and nav). Replace the lookup form with filter controls: state select, `Desde`/`Hasta` date inputs, search input (label indicating order number or client name), and pagination; use `usePedidos` with filters and reset skip on filter changes.
  - Render a management table with order number, date, client, state badge, total, item count, and a "Ver detalle" action/row selection. Selecting an order sets `selectedPedidoId` in local state (no new route needed).
  - Below/next to the table, when selected, use `usePedidoDetail(selectedId)` + `useOrderHistory(selectedId)` (existing history endpoint for timeline, satisfying `audit-trail` UI contract) to render `PedidoDetailView` (with client), `OrderStateActions` (roles from `authStore`), and `OrderHistoryTimeline`. Handle loading/error; preserve motive/error behavior of `OrderStateActions`.
  - On transition success, `useAvanzarEstado`'s prefix invalidation refreshes list, detail and history automatically.
- `frontend/src/app/router.tsx`: import `PedidosPage`/`PedidoDetallePage`; in `routeElement` map `/pedidos` to `<PedidosPage />`; replace the `/pedidos/:pedidoId` placeholder with `<PedidoDetallePage />`. Existing role guards (`CLIENT`/`ADMIN` for both; `PEDIDOS`/`ADMIN` for `/gestion/pedidos`) remain unchanged. `shared/config/navigation.ts` needs no menu changes.
- Alternative for management detail: separate `/gestion/pedidos/:pedidoId` route — rejected for this change because a selected-order detail panel on `/gestion/pedidos` keeps the existing route/UI contract and avoids adding another guarded route; can be added later if deep linking is needed.

### 7. Checkout confirmation persistence and rehydration

- Add a small session-storage helper in `frontend/src/features/checkout/model/confirmation-storage.ts` (key e.g. `food-store-checkout-pedido-id`) to read/write/clear only the created `pedidoId`; do not persist the full `PedidoCreateResponse` snapshot. Rationale: the order is already persisted server-side, and the detail endpoint is the canonical source for state/items/address/totals.
- Update `CheckoutPage`:
  - On successful creation (`201`), after clearing the cart, persist `created.id` before showing the confirmation.
  - On mount/refresh, if the cart is empty and a persisted id exists (and no new creation just happened), rehydrate via `usePedidoDetail(persistedId)` (or `getPedido`) and render `OrderConfirmation` from that detail; handle loading and detail errors.
  - If the user starts a new checkout with cart items, ignore/clear the old persisted id so the wizard is shown instead of an old confirmation.
  - If the rehydrated detail request fails (e.g. `403`/`404`/network), clear/ignore the persisted id and show an error/normal checkout state; never show stale confirmation data.
- Update `OrderConfirmation` to accept either `PedidoCreateResponse` or `PedidoDetailResponse` (both satisfy the displayed fields; detail items additionally include resolved `exclusiones`). Keep the existing `PENDIENTE - Esperando pago` copy for the initial pending order and derive the visible state from `estado_codigo` for rehydrated detail so a later status is not mislabeled. Keep the "Ir a pagar" and "Ver detalle del pedido" actions unchanged (`paymentStore.startCheckout(id)` / `/pagar/:pedidoId` and `/pedidos/:pedidoId`).
- Rationale: resolves the deferred 11/12 follow-up without duplicating order state in local storage. Alternative: leave confirmation only in component state — rejected because a refresh or navigation loses it; alternative: persist the whole creation response — rejected because it can go stale (state/payment/data changes) and duplicates canonical detail.

### 8. Tests and verification

- Backend (`backend/tests/modules/pedidos/`):
  - Add list/detail route/service tests covering: role scope (client own, PEDIDOS/ADMIN all, STOCK 403, unauth 401), ordering/tie-break, pagination/total, state filter, inclusive UTC date bounds, `desde > hasta` 400, numeric id search, client-name search (case-insensitive/escaped), search never widens client scope, invalid params 400.
  - Detail tests covering: full fields, owner/client/manager/admin access, other-client 403, unknown 404, snapshot immutability after product rename/price/soft delete, exclusion name resolution including soft-deleted ingredient, address snapshot after address edit/delete, subtotal/total from snapshots, client data for soft-deleted user, chronological history with `SISTEMA` and user actors/motive, no payment fields.
- Frontend:
  - Extend `shared/api/pedidos.test.ts` for `getPedidos` params/path and `getPedido` path.
  - Add tests for `features/order-visibility` hooks/detail view/badge; update `features/order-fsm/model/use-order-fsm.test.tsx` for `['pedidos']` invalidation.
  - Add tests for `pages/pedidos` list/detail and rework `pages/gestion-pedidos/ui/GestionPedidosPage.test.tsx` for table filters/search/pagination, selection/detail/FSM/timeline and refresh after transition.
  - Extend `pages/checkout/ui/CheckoutPage.test.tsx` and `features/checkout/ui/OrderConfirmation.test.tsx` for session id persistence, refresh/revisit rehydration via `getPedido`, new-checkout clearing, detail failure fallback, canonical state display, and preserved confirmation actions.
  - Update `app/router.test.tsx` expectations for `/pedidos`, `/pedidos/:pedidoId` and `/gestion/pedidos` while keeping role-guard coverage.
- Verification: backend `pytest` (with `TEST_DATABASE_URL`), frontend `npm test`, `npm run typecheck`, `npm run build`, and `openspec validate 13-order-visibility --strict`.

## Risks / Trade-offs

- [US-050/US-052 mention payment status, but payment data is unavailable until `14`] → Follow the roadmap's explicit out-of-scope boundary: `13` returns no payment fields; `14` adds `pagos`/payment status additively to the detail response and UI.
- [US-051/052 mention `/api/admin/pedidos` while the roadmap uses role-scoped `/pedidos`] → Use `/api/v1/pedidos` for both roles; an alias can be added later without breaking clients if required.
- [Date filters interpreted in UTC may surprise local users near midnight] → Document UTC inclusive-date semantics in the UI/help text and tests; `desde > hasta` is rejected.
- [Client-name search on a joined soft-deleted user] → Join `usuarios` without the soft-delete filter and include all orders; actor/client display falls back to email if names are blank.
- [Exclusion names are resolved from live ingredient rows, not snapshotted] → Soft-deleted ingredients are included in lookup; only an impossible physical delete falls back to `Ingrediente {id}`. No schema change is introduced.
- [`Pedido` has no stored subtotal] → Compute subtotal from immutable snapshot lines on reads; stored `total`/`costo_envio` are returned unchanged. Since snapshots are immutable, reads remain consistent without a migration.
- [Changing `useAvanzarEstado` invalidation from one history key to the whole `['pedidos']` prefix could refetch more queries] → Acceptable for this app's small query set; it guarantees table/detail/history consistency after transitions.
- [Reworking `/gestion/pedidos` changes existing lookup tests/UX] → Intentional per change 12 design; tests are updated and the page still lets users find an order by number and operate the FSM on the same route.
- [Persisted checkout order id could be stale across a later session/refresh] → Persist only the id for the tab session, ignore/clear it when starting a new checkout with cart items, and clear/fallback on detail load failure; rehydrated confirmation always reads canonical detail state.
- [List query join + correlated aggregate could grow expensive at large volume] → Existing indexes cover scope/state/date and detail order id; no new index/migration is required for current scale; can optimize later with denormalized counts if needed.

## Migration Plan

- No database migration; no schema/data changes.
- Deploy backend first so `GET /api/v1/pedidos` and `GET /api/v1/pedidos/{id}` are available, then deploy the frontend that consumes them. Existing order creation, FSM, history and checkout behavior remain unchanged.
- Rollback is a code revert of backend/frontend changes; existing orders, snapshots, history and totals remain valid. No downgrade step is required.
