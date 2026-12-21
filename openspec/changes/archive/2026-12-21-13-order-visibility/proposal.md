# Proposal

## Why

Orders can currently be created and transitioned through the FSM, but clients cannot list or inspect their own orders and `PEDIDOS`/`ADMIN` only have a minimal lookup-by-id screen. This change delivers order visibility (US-049 to US-052): role-scoped order listing, full order detail with snapshots and exclusions, and the "Mis pedidos" and order-management panel UIs.

## What Changes

- Add authenticated `GET /api/v1/pedidos` with role-scoped visibility: `CLIENT` sees only their own orders; `PEDIDOS` and `ADMIN` see every order. It returns a paginated list ordered by creation date descending with total count, and supports filtering by `estado`, date range (`desde`/`hasta`), and management search by order number or client name.
- Add authenticated `GET /api/v1/pedidos/{id}` with full order detail: customer data, snapshot lines with ingredient exclusion names, delivery address snapshot, subtotal/shipping/total, and chronological state history. Owners may read their own orders; `PEDIDOS`/`ADMIN` may read any order; other clients receive `403`.
- Replace the `/pedidos` placeholder with the client "Mis pedidos" list and `/pedidos/:pedidoId` detail with the state timeline.
- Replace the minimal `/gestion/pedidos` lookup with a filterable/searchable paginated management table plus order detail with the existing FSM actions and timeline.
- Persist only the newly created order id for the browser session and rehydrate the checkout confirmation from `GET /api/v1/pedidos/{id}` after refresh or revisit, so the confirmation no longer depends solely on component-local state (follow-up deferred from `11`/`12`).
- Add backend and frontend tests for scoping, filters, pagination, detail composition, access errors, checkout confirmation rehydration, and the new pages.
- Keep payment records/status out of scope: the `Pago` table and payment block are added by `14-payments-mercadopago`, per the roadmap; the order detail will be extended there.

## Capabilities

### New Capabilities
- `pedidos-consulta`: Read-side order visibility — role-scoped paginated listing with state/date/search filters and full order detail with snapshots, resolved exclusion names, client data, address snapshot, totals, and chronological history, plus the client/management UI surfaces and checkout confirmation rehydration that consume them.

### Modified Capabilities
- None. Order creation (`pedidos`), FSM rules (`pedido-fsm`), snapshots (`snapshots`), and the history endpoint (`audit-trail`) keep their existing contracts; the management page reuses the FSM/timeline components.

## Impact

- **Backend**: `app/modules/pedidos` (list/detail repository queries, schemas, `listar_pedidos`/`obtener_pedido` services, `GET /pedidos` and `GET /pedidos/{id}` routes), reusing existing UoW repositories, auth/RBAC, RFC 7807 errors, and history actor resolution. No migration: `pedidos`, `detalles_pedido`, `historial_estados_pedido`, and related indexes already exist.
- **APIs**: `GET /api/v1/pedidos` (`200` paginated list), `GET /api/v1/pedidos/{id}` (`200` detail); `400` validation, `401` unauthenticated, `403` role/ownership, `404` unknown order. No `/admin/pedidos` alias is added; the roadmap and Integrador define the role-scoped `/pedidos` endpoints.
- **Frontend**: `shared/api/pedidos.ts` (list/detail types and calls), new `features/order-visibility` hooks/components, `pages/pedidos` (client list/detail), reworked `pages/gestion-pedidos`, router wiring, shared order-status labels, TanStack Query invalidation after FSM transitions, and checkout confirmation session rehydration via the detail endpoint.
- **Data/schema**: no database changes.
- **Dependencies/systems**: existing FastAPI/SQLModel/PostgreSQL stack, TanStack Query, React Router, existing `order-fsm` actions/timeline, and shared UI primitives. No new external dependencies.
