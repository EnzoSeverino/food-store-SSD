# Proposal

## Why

Orders currently exist only in `PENDIENTE` with their initial history row: there is no controlled way to advance or cancel them, no stock effect on confirmation/cancellation, and no endpoint to audit transitions. This change delivers the explicit order state machine (US-039 to US-044, US-065) so `PEDIDOS`/`ADMIN` can operate the lifecycle, `14-payments-mercadopago` can confirm an order as `SISTEMA` through the same transition function, and every state change is recorded append-only.

## What Changes

- Add an explicit order FSM in the service layer with the transition map `PENDIENTE -> {CONFIRMADO, CANCELADO}`, `CONFIRMADO -> {EN_PREP, CANCELADO}`, `EN_PREP -> {EN_CAMINO, CANCELADO}`, `EN_CAMINO -> {ENTREGADO}`, and `ENTREGADO`/`CANCELADO` terminal with no outgoing transitions.
- Add authenticated `PATCH /api/v1/pedidos/{id}/estado` (`CLIENT` owner for pending cancellation, `PEDIDOS`, `ADMIN`; `STOCK` denied) accepting `{ nuevo_estado, motivo? }`. It validates the transition, terminal state, actor role and ownership, requires a non-empty `motivo` when cancelling, rejects manual `PENDIENTE -> CONFIRMADO` (RN-FS02), and returns the updated order state.
- Add atomic stock effects inside the same Unit of Work as the state change: decrement each product's aggregated ordered quantity on `PENDIENTE -> CONFIRMADO` (conditional update; any failure rolls back the whole transition), and restore it on cancellation from `CONFIRMADO` or `EN_PREP`.
- Expose an internal `avanzar_estado()` service function that accepts a system actor (`usuario_id = NULL`, recorded as `SISTEMA`) restricted to `PENDIENTE -> CONFIRMADO`, so `14` can confirm orders from the payment webhook without duplicating FSM or stock logic.
- Add authenticated `GET /api/v1/pedidos/{id}/historial` returning the append-only transition history ordered chronologically with previous state, new state, timestamp, actor (`SISTEMA` or user) and motif; owned by `CLIENT` (own orders), `PEDIDOS` and `ADMIN`.
- Add reusable frontend FSM controls (advance and cancel actions per state/role, confirmation modal with required cancellation motive) and a chronological state timeline, wired into a minimal `/gestion/pedidos` panel for `PEDIDOS`/`ADMIN` that loads an order by id. Order lists and full detail pages remain in `13-order-visibility`, which will reuse these components.
- Add backend and frontend tests covering valid/invalid/terminal transitions, role and ownership rules, required motive, stock decrement/restore atomicity and rollback, `SISTEMA` confirmation, chronological history, and the UI controls/timeline.

## Capabilities

### New Capabilities
- `pedido-fsm`: Order lifecycle rules and operations — transition map, state-transition endpoint, actor/role/ownership authorization, mandatory cancellation motive, automatic-only confirmation with system actor entry point, atomic stock decrement on confirmation and restore on cancellation, terminal states, and the management UI controls.
- `audit-trail`: Append-only order state history — every transition inserts one ordered record with previous/new state, timestamp, actor (user or `SISTEMA`) and motif; `GET /api/v1/pedidos/{id}/historial` exposes it chronologically with authorization, and the UI renders the state timeline.

### Modified Capabilities
- None. `pedidos` (order creation) and `stock` (staff stock management endpoints) keep their existing contracts; order-driven stock effects and the history endpoint are specified by the new capabilities.

## Impact

- **Backend**: `app/modules/pedidos` (`fsm.py` transition map/role matrix, repository locking/history/detail queries, schemas for transition/history, `avanzar_estado` service, router endpoints), `app/modules/productos/repository.py` (atomic stock adjustment usable for order transitions), `app/db/seed.py` state codes reused as-is (`EN_PREP`, `EN_CAMINO`), and test fixtures using the same seed codes.
- **APIs**: `PATCH /api/v1/pedidos/{id}/estado` (`200`), `GET /api/v1/pedidos/{id}/historial` (`200`); RFC 7807 errors (`400` validation/motive, `401`, `403`, `404`, `409` invalid transition/terminal/stock conflict).
- **Frontend**: `shared/api/pedidos.ts` (new types and calls), new reusable order-FSM feature components/hooks, minimal `pages/gestion-pedidos` panel wired to `/gestion/pedidos`, router change, and tests.
- **Data/schema**: no migration required — `pedidos`, `detalles_pedido`, `historial_estados_pedido` and `estados_pedido` already exist from `01`/`11`; history remains append-only (no update/delete paths).
- **Dependencies/systems**: reuses existing auth/RBAC dependencies, Unit of Work, `AppError` handlers, `shared/api` client, TanStack Query, `shared/ui` Modal/Button/Input. No new external dependencies.
