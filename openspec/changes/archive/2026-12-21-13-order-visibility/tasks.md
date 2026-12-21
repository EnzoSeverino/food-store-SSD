# Tasks

## 1. Backend order listing

- [x] 1.1 Add list response schemas in `backend/app/modules/pedidos/schemas.py` (`PedidoListItem`, `PedidoListResponse`) with two-decimal serialization and `cantidad_items`/`cliente_nombre`, and extend `PedidoRepository` with `list_visible(...)` supporting role scope via `usuario_id`, `estado`, UTC `desde`/`hasta`, numeric-or-client-name `busqueda`, deterministic newest-first ordering, and filtered total. Verify by running `pytest backend/tests/modules/pedidos/test_pedidos_schemas.py` and adding repository/query assertions in the new list visibility tests.
- [x] 1.2 Add `listar_pedidos(...)` in `backend/app/modules/pedidos/service.py` with manager (`PEDIDOS`/`ADMIN`) vs `CLIENT` scope resolution, `desde > hasta` `400` validation, search trimming, and paginated response assembly, then expose `GET /api/v1/pedidos` in `router.py` with `skip`/`limit`/`estado`/`desde`/`hasta`/`busqueda` query params and `require_role(["CLIENT", "PEDIDOS", "ADMIN"])`. Verify with new tests in `backend/tests/modules/pedidos/test_order_visibility_routes.py` covering client-only scope, manager/admin all orders, `STOCK` 403, unauthenticated 401, state/date/search filters, pagination/total, newest-first order, and invalid params 400.

## 2. Backend order detail

- [x] 2.1 Add detail schemas (`ExclusionIngredienteRead`, `DetallePedidoDetailRead`, `ClientePedidoRead`, `PedidoDetailResponse`) in `backend/app/modules/pedidos/schemas.py` reusing `DireccionSnapshot`/`HistorialRead`, and implement `obtener_pedido(...)` in `service.py` with ownership/role authorization, snapshot line subtotals, stored address/totals, batch ingredient-name resolution including soft-deleted ingredients, soft-deleted client resolution, and a shared chronological history/actor helper refactored out of `obtener_historial`. Verify with tests covering full payload, snapshot immutability after product rename/price/soft-delete, deleted-ingredient exclusion names, edited/deleted address snapshot, subtotal/total consistency, client data, chronological actors/`SISTEMA`/motive, and absence of payment fields.
- [x] 2.2 Expose `GET /api/v1/pedidos/{id}` in `backend/app/modules/pedidos/router.py` guarded by `require_role(["CLIENT", "PEDIDOS", "ADMIN"])` and returning `PedidoDetailResponse`; align the `tests/modules/pedidos/conftest.py` order fixture's address snapshot if needed for schema validation. Verify with route tests covering owner `CLIENT`, other-client `403`, `PEDIDOS`/`ADMIN` any order, `STOCK` `403`, unauthenticated `401`, unknown order `404`, and unchanged existing history/FSM tests.

## 3. Frontend API and order visibility feature

- [x] 3.1 Extend `frontend/src/shared/api/pedidos.ts` with `PedidoListParams`, `PedidoListItem`, `PedidoListResponse`, `ExclusionIngrediente`, `PedidoItemDetail`, `PedidoCliente`, `PedidoDetailResponse`, `getPedidos(params)`, and `getPedido(pedidoId)`, and re-export them from `shared/api/index.ts`. Verify with extended `frontend/src/shared/api/pedidos.test.ts` assertions for GET paths and query params.
- [x] 3.2 Extract `ESTADO_LABELS` into `frontend/src/shared/lib/order-status.ts` and have `features/order-fsm/model/fsm.ts` import/re-export it so existing `@/features/order-fsm` imports stay unchanged. Verify `frontend/src/features/order-fsm/model/fsm.test.ts` and `npm run typecheck` pass.
- [x] 3.3 Create `frontend/src/features/order-visibility/` with query hooks/keys (`usePedidos`, `usePedidoDetail`, `pedidosListQueryKey`, `pedidoDetailQueryKey`), date formatting, `PedidoEstadoBadge`, presentational `PedidoDetailView` (items/snapshots/exclusions/address/totals/client), and public `index.ts`. Verify with new unit/component tests for query keys/params, detail rendering, empty exclusions/notes, and badge labels.
- [x] 3.4 Update `features/order-fsm/model/use-order-fsm.ts` so `useAvanzarEstado` invalidates the `['pedidos']` prefix on success, and update `features/order-fsm/model/use-order-fsm.test.tsx` to expect the prefix invalidation. Verify the hook test passes and detail/list/history queries are covered by that prefix.

## 4. Client order pages and routing

- [x] 4.1 Create `frontend/src/pages/pedidos/` with `PedidosPage` (state filter, newest-first list, total/item count/date/state/total display, pagination, loading/error/empty states, links to `/pedidos/:pedidoId`) and `PedidoDetallePage` (positive id validation, detail query, `PedidoDetailView`, `OrderHistoryTimeline` from embedded `historial`, loading/error/no FSM actions). Verify with new page tests covering list rendering/filter/pagination/empty/error and detail rendering/error/timeline/no transition buttons.
- [x] 4.2 Wire `PedidosPage` at `/pedidos` in `routeElement` and replace the `/pedidos/:pedidoId` placeholder with `PedidoDetallePage` in `frontend/src/app/router.tsx`; export both from `pages/pedidos/index.ts`. Verify `app/router.test.tsx` for unauthenticated redirect, CLIENT/ADMIN access, STOCK 403, route rendering, and no placeholder text.

## 5. Order management panel

- [x] 5.1 Rework `frontend/src/pages/gestion-pedidos/ui/GestionPedidosPage.tsx` to load `usePedidos` with state/date/search filters and pagination, render the management table (number, date, client, state, total, item count), select an order into an inline detail section using `usePedidoDetail` + `useOrderHistory`, and compose `PedidoDetailView` with existing `OrderStateActions` and `OrderHistoryTimeline`; reset pagination when filters change and keep errors/empty states visible. Verify with reworked `GestionPedidosPage.test.tsx` covering filters/search, row selection, detail/FSM/timeline rendering, role-dependent actions, transition refresh, and error/loading states.
- [x] 5.2 Update existing management/router tests that referenced the old lookup-by-id UI (`GestionPedidosPage.test.tsx`, `app/router.test.tsx`) to assert the new filterable table/detail panel while preserving `/gestion/pedidos` role-guard coverage for `PEDIDOS`/`ADMIN` and 403 for `CLIENT`/`STOCK`. Verify `npm test -- --run frontend/src/pages/gestion-pedidos frontend/src/app/router.test.tsx` (or the repo's equivalent Vitest command) passes.

## 6. Checkout confirmation rehydration

- [x] 6.1 Add a session-storage helper in `frontend/src/features/checkout/model/confirmation-storage.ts` for only the created order id, and update `CheckoutPage` to persist the id on successful creation and rehydrate confirmation from `usePedidoDetail`/`getPedido` when `/checkout` is refreshed or revisited with an empty cart; ignore/clear old ids for a new checkout with cart items and fall back on detail load errors. Verify with `CheckoutPage.test.tsx` coverage for create+reload rehydration, action navigation, new-checkout clearing, and detail failure fallback.
- [x] 6.2 Update `OrderConfirmation` to accept both creation and detail response shapes (canonical state/items/address/totals, preserving `PENDIENTE - Esperando pago` for pending orders and existing detail/payment actions), and verify `OrderConfirmation.test.tsx` + `CheckoutPage.test.tsx` for rehydrated content, canonical status, and preserved actions.

## 7. Integration verification

- [x] 7.1 Run the full backend test suite (`pytest` with `TEST_DATABASE_URL`) and confirm all existing order creation/FSM/history tests plus new visibility tests pass and no Alembic migration was added.
- [x] 7.2 Run frontend `npm test`, `npm run typecheck`, and `npm run build`, confirming all order visibility/FSM/router/checkout-confirmation tests and type checks pass.
- [x] 7.3 Run `openspec validate 13-order-visibility --strict` and confirm the change validates with no errors or warnings; confirm the diff contains only planning/implementation files for this change and no payment/schema changes from `14`.

## Workflow follow-up

- Archive the change after review and apply are complete; syncing `pedidos-consulta` into `openspec/specs/` is handled by the archive workflow.
- Do not start `14-payments-mercadopago` until this change is archived and its dependency `13-order-visibility` is closed.
