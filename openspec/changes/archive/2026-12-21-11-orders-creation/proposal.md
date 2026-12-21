# Proposal

## Why

Clients can already assemble a cart and manage delivery addresses, but there is no way to turn that cart into a persistent order. This change delivers atomic order creation with price/name/address snapshots and the pre-checkout validation experience (US-035 to US-038, US-069 to US-071), giving `12-order-fsm` the `PENDIENTE` orders and initial audit record it depends on.

## What Changes

- Add the `Pedido`, `DetallePedido` and `HistorialEstadoPedido` models and their reversible Alembic migration, with FKs to `usuarios`, `estados_pedido`, `formas_pago`, `direcciones` and `productos`, `INTEGER[]` personalization, JSONB address snapshot, and append-only history rows.
- Add authenticated `POST /api/v1/pedidos` (`CLIENT`/`ADMIN`) that validates the authenticated user's owned address, an enabled payment method, every product's existence/availability and sufficient stock under `SELECT ... FOR UPDATE` inside a single Unit of Work, snapshots product name/price and the delivery address, computes `total = sum(subtotals) + costo_envio` (`50.00` v1), inserts the order in `PENDIENTE`, its lines and the initial `HistorialEstadoPedido` row with `estado_desde = NULL`, and persists all-or-nothing.
- Add authenticated `POST /api/v1/pedidos/validar` (`CLIENT`/`ADMIN`) that performs a read-only pre-checkout evaluation and reports per-product availability/stock problems (including remaining stock) and price drift between the cart price and the current catalog price, plus the current subtotal/shipping/total.
- Add the checkout UI under `/checkout` for `CLIENT`/`ADMIN`: step wizard (address → payment method → summary), pre-checkout validation, explicit price-drift resolution (accept new prices or return to cart), stock/availability feedback with the option to remove blocked products, and a confirmation screen with order number, items, totals, address snapshot, `PENDIENTE - Esperando pago` status and pay/detail actions. The cart is cleared only after a successful `201`.
- Add an "Iniciar checkout" entry point from the cart summary/drawer, a line-price update action in the cart store for accepted price changes, and placeholder routes for order detail/payment that later changes (`13-order-visibility`, `14-payments-mercadopago`) will replace.
- Add backend and frontend tests covering atomicity, stock/availability validation, snapshots immutability, ownership, payment-method validation, price drift and the checkout/confirmation UI.

## Capabilities

### New Capabilities
- `pedidos`: Atomic order creation from the cart — authenticated endpoint contract, address ownership, enabled payment method, stock/availability verification under row locks before any insert, `PENDIENTE` initial state with initial history record, total/shipping calculation, authorization, and the checkout/confirmation UI.
- `snapshots`: Immutable order snapshots — product name and unit price copied to each order line, delivery address copied to the order, and totals computed from the snapshot values so later catalog or address changes never alter existing orders.
- `pre-checkout`: Read-only checkout validation — `POST /api/v1/pedidos/validar` reports insufficient stock, unavailable/deleted/missing products and price drift without writing to the database, and the UI resolves price drift explicitly before confirming.

### Modified Capabilities
- None. (No existing spec-level requirement changes; the cart and address capabilities keep their current contracts. Checkout consumes them and adds a cart price-update helper internally.)

## Impact

- **Backend**: `app/modules/pedidos` (models, repository, schemas, service, router), additions in `app/modules/productos/repository.py` (locking read and removable-ingredient lookup), `app/core/uow.py` wiring, `app/db/base.py` model registration, `app/main.py` router inclusion, and a new Alembic migration on top of `d4e5f6a7b8c9`.
- **APIs**: `POST /api/v1/pedidos` (`201`), `POST /api/v1/pedidos/validar` (`200`); both require Bearer auth with role `CLIENT` or `ADMIN` and use the RFC 7807 envelope for errors.
- **Frontend**: new `shared/api/pedidos.ts` types/calls, `features/checkout` model/UI, `pages/checkout` page, router entries (`/checkout`, placeholder `/pedidos/:pedidoId` and `/pagar/:pedidoId`), an entry link in the cart summary, and a line-price update action in `shared/stores/cart-store.ts`.
- **Data/constraints**: new tables `pedidos`, `detalles_pedido`, `historial_estados_pedido`; snapshot columns preserve history even after address deletion (`direccion_id` FK uses `ON DELETE SET NULL`) or product price/name changes; history table has no `updated_at` and no update/delete paths.
- **Dependencies/systems**: reuses existing auth/RBAC, Unit of Work, error handlers, address ownership, product stock/ingredient data, `shared/api` client error mapping, TanStack Query mutations, `shared/ui`, `formatPrice`, and `paymentStore.startCheckout`. No new external dependencies.
