# Design

## Context

See `proposal.md` for motivation and the three delta specs (`pedidos`, `snapshots`, `pre-checkout`) for observable requirements. Current state relevant to this change:

- `estados_pedido` (`EstadoPedido`, seeded with `PENDIENTE..CANCELADO`) and `formas_pago` (`FormaPago`, seeded with `MERCADOPAGO`, `EFECTIVO`, `TRANSFERENCIA`, all `habilitado=true`) already exist as models and tables from `01`/`03`. `EstadoPedido` lives in `app/modules/pedidos/model.py`; `FormaPago` in `app/modules/pagos/model.py`.
- `app/core/uow.py` builds repositories per request and commits on clean exit / rolls back on exception. `BaseRepository` provides `create` (flush + refresh), `get_by_id`, pagination and soft delete; it never commits.
- `Producto` has `precio_base NUMERIC(10,2)`, `stock_cantidad`, `disponible`, `deleted_at`; `ProductoRepository` already has atomic stock updates, catalog filters and ingredient listing. `ProductoIngrediente` carries `es_removible`.
- `DireccionEntrega` is owned via `usuario_id`, has `calle`, `numero`, `piso_departamento`, `ciudad`, `codigo_postal`, `es_principal`; `DireccionRepository.get_for_user(id, usuario_id)` enforces ownership and `delete_address` hard-deletes rows (no soft delete).
- `app/main.py` mounts routers under `/api/v1`; `get_current_user`/`require_role` enforce auth/RBAC; `AppError` subclasses (`NotFoundError` 404, `InputValidationError` 400, `ConflictError` 409) render the RFC 7807 envelope. Request schemas use `BaseSchema` (`extra="forbid"`).
- Latest Alembic revision is `d4e5f6a7b8c9` (direcciones). `backend/tests/conftest.py` runs `alembic upgrade head` on `TEST_DATABASE_URL` and truncates a fixed table list between tests, so new tables must be added there.
- Frontend: `useCartStore` (persisted `food-store-cart`) stores `CartItem { productoId, producto: { id, nombre, precio, imagenUrl? }, cantidad, personalizacion: { exclusiones: number[]; nota? } | null }`; `CartSummary` renders rows/total/clear and is used in `CartDrawer` and `CarritoPage`; `shared/api` wraps Axios with `ApiError` mapping; `shared/config/navigation.ts` gives `CLIENT`/`ADMIN` access to `/carrito` and `/pedidos`; `router.tsx` renders `PlaceholderPage` for nav items without a page. `paymentStore.startCheckout(pedidoId)` exists for the later payment flow.

## Goals / Non-Goals

**Goals:**
- Add order persistence (`Pedido`, `DetallePedido`, `HistorialEstadoPedido`) and a reversible migration.
- Implement atomic `POST /api/v1/pedidos` and read-only `POST /api/v1/pedidos/validar` with the response shapes and error semantics in the specs.
- Deliver the `/checkout` wizard, price-drift resolution, cart clearing on success only, and the confirmation screen.
- Cover the behavior with backend and frontend tests following existing project patterns.

**Non-Goals:**
- Order state transitions, stock decrement/restore, `PATCH /pedidos/{id}/estado`, or `GET /pedidos/{id}/historial` (`12-order-fsm`).
- `GET /pedidos`, `GET /pedidos/{id}`, client/management lists or detail pages (`13-order-visibility`). Only placeholder routes are added for confirmation links.
- MercadoPago integration, payment records, webhooks or polling (`14-payments-mercadopago`).
- Configurable shipping (`17-system-config`); shipping stays at `50.00` and is persisted per order.
- Pickup orders without an address: `direccion_id` is required by the creation API even though the column is nullable for `ON DELETE SET NULL`.
- Serving a payment-method catalog endpoint; the three stable seed codes are used directly by the UI (RN-DA02).

## Decisions

### 1. Schema: three tables with snapshot columns

- `pedidos`: `id BIGSERIAL PK`; `usuario_id BIGINT NOT NULL FK usuarios(id) ON DELETE RESTRICT`; `estado_codigo VARCHAR(30) NOT NULL FK estados_pedido(codigo)`; `forma_pago_codigo VARCHAR(30) NOT NULL FK formas_pago(codigo)`; `direccion_id BIGINT NULL FK direcciones(id) ON DELETE SET NULL`; `direccion_snapshot JSONB NOT NULL`; `notas TEXT NULL`; `costo_envio NUMERIC(10,2) NOT NULL DEFAULT 50.00 CHECK (costo_envio >= 0)`; `total NUMERIC(10,2) NOT NULL CHECK (total >= 0)`; `created_at`/`updated_at` timestamptz. Indexes on `usuario_id`, `estado_codigo`, `created_at`.
- `detalles_pedido`: `id BIGSERIAL PK`; `pedido_id BIGINT NOT NULL FK pedidos(id) ON DELETE CASCADE` (indexed); `producto_id BIGINT NOT NULL FK productos(id) ON DELETE RESTRICT` (indexed); `nombre_snapshot VARCHAR(200) NOT NULL`; `precio_snapshot NUMERIC(10,2) NOT NULL CHECK (precio_snapshot >= 0)`; `cantidad INTEGER NOT NULL CHECK (cantidad >= 1)`; `personalizacion INTEGER[] NULL`; `nota VARCHAR(200) NULL`; timestamps.
- `historial_estados_pedido`: `id BIGSERIAL PK`; `pedido_id BIGINT NOT NULL FK pedidos(id) ON DELETE CASCADE` (indexed); `estado_desde VARCHAR(30) NULL FK estados_pedido(codigo)`; `estado_nuevo VARCHAR(30) NOT NULL FK estados_pedido(codigo)`; `usuario_id BIGINT NULL FK usuarios(id) ON DELETE SET NULL` (`NULL` means `SISTEMA`); `motivo TEXT NULL`; `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. No `updated_at` and no update/delete repository paths; it is append-only.
- `direccion_snapshot` JSONB object: `{direccion_id, calle, numero, piso_departamento, ciudad, codigo_postal}`. JSONB is chosen over five columns because the snapshot is an opaque historical blob consumed whole by order detail/confirmation and avoids schema churn; `direccion_id` inside the snapshot preserves the original id after the FK is set null by address deletion. Alternative: denormalized columns — rejected for column sprawl.
- Store `personalizacion` as PostgreSQL `ARRAY(Integer)` (RN-PE07), sorted unique ids; `NULL` stored when empty while the API returns `[]`. Keep `nota` on lines to consume the existing cart customization contract; `notas` on the order for the checkout textarea. Money uses `Decimal`/`numeric(10,2)` with cents-safe quantization.
- `Pedido` has no `subtotal` column: `subtotal = total - costo_envio` equals the sum of line snapshots; this avoids a third money column that could drift from line rows.

### 2. Migration and wiring

- New revision `e5f6a7b8c9d0_create_pedidos_tables.py` with `down_revision = "d4e5f6a7b8c9"`; `upgrade` creates the three tables, indexes, FKs and checks; `downgrade` drops them in reverse order (indexes then tables).
- Register new models in `app/db/base.py` (it already imports `EstadoPedido`; add `Pedido`, `DetallePedido`, `HistorialEstadoPedido`) so Alembic metadata sees them.
- Wire `UnitOfWork` with `pedidos`, `detalles_pedido`, `historial_estados_pedido` repositories; add `ProductoRepository.lock_by_ids(producto_ids)` (`select(Producto).where(Producto.id.in_(ids)).order_by(Producto.id).with_for_update()`) and `removable_ingredient_ids_for(producto_ids)` returning `{producto_id: set[ingrediente_id]}` filtered by `es_removible = true`.
- Add `app/modules/pedidos/{model,repository,schemas,service,router}.py`; include the router in `app/main.py` under `/api/v1` with prefix `/pedidos`.

### 3. `POST /api/v1/pedidos` contract

- Roles: `require_role(["CLIENT", "ADMIN"])` (ADMIN parity follows the project convention where ADMIN is explicitly listed on client routes). Request (`BaseSchema`, extra forbidden):
  `{ direccion_id: int > 0, forma_pago_codigo: str, notas?: str <= 500, items: [ { producto_id: int > 0, cantidad: int >= 1, exclusiones?: int[] default [], nota?: str <= 200, precio_unitario?: Decimal >= 0 (2 decimals) } ] }`, at least one item, max 100 items.
- `201` response (`PedidoCreateResponse`): `id`, `estado_codigo`, `forma_pago_codigo`, `subtotal`, `costo_envio`, `total`, `notas`, `direccion_snapshot`, `items: [{ producto_id, nombre_snapshot, precio_snapshot, cantidad, personalizacion, nota, subtotal }]`, `created_at`; `Decimal` fields serialize as floats like product responses. Order number in the UI is the order `id` (`#id`).
- Service flow (one `UnitOfWork` context in the router):
  1. Normalize `forma_pago_codigo` (trim/uppercase), notes and exclusions (dedupe, sort).
  2. Load owned address with `DireccionRepository.get_for_user(direccion_id, usuario_id)`; `None` → `404` (`Address not found.`). Build snapshot from the row.
  3. Load `forma_pago`; missing or `habilitado = false` → `400` field error `forma_pago_codigo`.
  4. `SELECT ... FOR UPDATE` every unique `producto_id` (sorted) via `ProductoRepository.lock_by_ids`; then validate every line before any insert:
     - missing product → `409`; `deleted_at` set → `409`; `disponible = false` → `409`;
     - each exclusion must be in that product's removable ingredient id set, else `400` field error `items.<i>.exclusiones`;
     - summed quantity per `producto_id` across lines must be `<= stock_cantidad`, else `409` naming product and available stock;
     - if `precio_unitario` is supplied and differs from `producto.precio_base`, `409` price-changed error (message names product, expected and current price).
  5. Compute line subtotals with `Decimal` and `subtotal = sum`, `total = subtotal + COSTO_ENVIO` (`Decimal("50.00")`).
  6. Create `Pedido` (`estado_codigo="PENDIENTE"`, snapshots, totals), flush to get id; create all `DetallePedido` rows; create initial `HistorialEstadoPedido` (`estado_desde=None`, `estado_nuevo="PENDIENTE"`, `usuario_id` = current user, `motivo=None`).
  7. Return serialized response; the UoW commits at context exit. Any raised `AppError` or DB exception triggers the UoW rollback, guaranteeing all-or-nothing (RN-PE01, RN-PE05).
- Stock is checked, not decremented: decrement belongs to `PENDIENTE → CONFIRMADO` in `12` (RN-FS03). The lock keeps stock consistent with concurrent adjustments during validation. Alternative: decrementing at creation — rejected because it conflicts with the FSM rule and would require compensating restore before payment confirmation.

### 4. `POST /api/v1/pedidos/validar` contract

- Same auth roles. Request: `{ items: [{ producto_id, cantidad >= 1, exclusiones?, precio_unitario: Decimal >= 0 (required) }] }` (non-empty, max 100). Unknown fields rejected with `400`.
- Read-only service `validar_pedido(uow, items)`:
  - Bulk-load products by ids including soft-deleted rows (`incluir_eliminados=True` equivalent SELECT), so deleted products can be reported instead of treated as missing.
  - Aggregate requested quantity per product across lines; aggregate price drift per product.
  - `problemas` entries: `{ producto_id, nombre | null, codigo: "no_encontrado" | "eliminado" | "no_disponible" | "stock_insuficiente", cantidad_solicitada, stock_disponible: int | null }`, one per affected product, priority deleted/unavailable over stock; `stock_insuficiente` compares aggregated quantity with `stock_cantidad`.
  - `cambios_precio` entries: `{ producto_id, nombre, precio_carrito, precio_actual }` for every found product whose sent `precio_unitario` differs from `precio_base`.
  - `subtotal` sums `cantidad × precio_actual` for found products (partial when any is missing), `costo_envio = 50.00`, `total = subtotal + costo_envio`. `valido = (not problemas) and (not cambios_precio)`.
  - Always `200` for a schema-valid body; findings are data, not HTTP errors. Alternative: return `409` on findings — rejected because the UI needs the full structured diagnosis and totals before deciding.
  - No writes and no locks; it never calls `create`/`update`/`flush` on domain entities.

### 5. Validation and error semantics

- Schema errors → `400` (`RequestValidationError` handler) with `errors`.
- Address not owned/missing → `404` (no existence leak, matching `direcciones`).
- Payment method unknown/disabled → `400` with `{field: "forma_pago_codigo", message: ...}`.
- Invalid exclusions → `400` with `items.<i>.exclusiones` error.
- Create-time stock/availability/price conflicts → `409` (`ConflictError`) with a detail naming the product and available stock or current price; the UI treats any `409` by re-running `/validar` and keeping the cart.
- All monetary outputs quantized to two decimals; `costo_envio` constant exported from the pedidos service for reuse by validation and creation.

### 6. Frontend API layer and cart price update

- `frontend/src/shared/api/pedidos.ts`: types (`PedidoItemPayload`, `CrearPedidoPayload`, `PedidoCreateResponse`, `ValidarPedidoPayload`, `ValidacionPedidoResponse`, `ProblemaValidacion`, `CambioPrecio`, `DireccionSnapshot`) and functions `crearPedido(payload)` (`POST /pedidos`) and `validarPedido(payload)` (`POST /pedidos/validar`); export from `shared/api/index.ts`. Errors flow through the existing `ApiError` mapping/toast policy.
- Extend `shared/stores/cart-store.ts` with `updateLinePrice(productoId, personalizacion, precio)`: updates `producto.precio` on the line identified by `cartLineKey` (no-op if absent), leaving identity, quantity and persistence format otherwise intact. Add unit tests. Alternative: keep accepted prices only in checkout component state — rejected because the cart would show stale prices after acceptance and a reload would lose them.
- Checkout builds `items` from cart lines: `producto_id`, `cantidad`, `exclusiones` (sorted array, empty when absent), `nota` (when present), `precio_unitario = item.producto.precio`. Order-level `notas` comes from an optional textarea in the summary.

### 7. Checkout routes, page, and components

- Routes in `app/router.tsx`, guarded by `RequireRole roles={['CLIENT','ADMIN']}`: `/checkout` → `CheckoutPage`; placeholder routes `/pedidos/:pedidoId` (`PlaceholderPage` title "Detalle del pedido") and `/pagar/:pedidoId` (title "Pagar pedido") so confirmation actions resolve until `13`/`14` replace them. No new nav item.
- Cart entry: `CartSummary` (shared by `CarritoPage` and `CartDrawer`) renders an "Iniciar checkout" `Link` to `/checkout` when items exist; clicking from the drawer also closes the drawer via `closeCartDrawer`. No cart mutation on navigation.
- `pages/checkout/ui/CheckoutPage.tsx` owns the wizard state (`paso: 'direccion' | 'pago' | 'resumen' | 'confirmacion'`, `direccionId`, `formaPago`, `notas`) and renders feature components from `features/checkout/ui/`:
  - `AddressStep`: uses `useAddresses()` (existing addresses feature), preselects `es_principal`, allows choosing another, shows loading/error/empty states; empty state links to `/direcciones` and blocks continuing.
  - `PaymentStep`: radio options `MERCADOPAGO`, `EFECTIVO`, `TRANSFERENCIA` (stable seed codes, labels "MercadoPago", "Efectivo", "Transferencia"); defaults to `MERCADOPAGO`, requires a selection to continue.
  - `SummaryStep`: selected address, payment method, items with quantity/unit price/exclusions/subtotal, optional `notas` textarea, subtotal/shipping/total from validation, "Volver" and "Confirmar pedido" (disabled until validation returns `valido`). Runs `validarPedido` on entry and whenever the cart/validation inputs change (TanStack Query mutation invoked from the page/hook).
  - `ValidationProblems`: lists each `problemas` item with product name, reason copy (stock remaining quantity, unavailable/deleted suggestion) and a "Quitar del carrito" action calling `removeItem(productoId)` (all lines of the product) then revalidating; if the cart becomes empty, show the empty state/link to catalog.
  - `PriceDriftNotice`: lists old vs new prices (`precio_carrito → precio_actual`) with "Aceptar nuevos precios" (calls `updateLinePrice` for every cart line of each affected product, then revalidates) and "Volver al carrito" (`navigate('/carrito')`, no order created, prices unchanged).
  - `OrderConfirmation`: replaces the wizard on `201`; shows `#id`, "PENDIENTE - Esperando pago", item snapshots, subtotal/shipping/total, `direccion_snapshot`, selected payment method and notes; buttons "Ir a pagar" (calls `usePaymentStore.getState().startCheckout(id)` and navigates to `/pagar/${id}`) and "Ver detalle del pedido" (`/pedidos/${id}`).
- On create success: `clearCart()` first, then render confirmation with the `201` response (no extra fetch). On create failure: keep cart, show error from `ApiError`, re-run validation on `409`; no confirmation.
- Empty cart on `/checkout`: render an empty state with link to `/` and no steps/confirmation.

### 8. Testing approach

- Backend (`backend/tests/modules/pedidos/`): `conftest.py` mirroring `direcciones/conftest.py` (app fixture with `TEST_DATABASE_URL`, `AsyncClient`, token helpers) plus helpers to create users/roles, addresses and products with stock/ingredients. Add `historial_estados_pedido`, `detalles_pedido`, `pedidos` to `conftest.py` truncation list (children first). Cover:
  - `POST /pedidos`: success `201` with PENDIENTE, line/address snapshots, total = subtotal + 50, initial history row (`estado_desde` null, actor creator), `personalizacion` INTEGER[]; schema 400 (empty items, quantity 0, unknown field); 401; 403 for STOCK/PEDIDOS; 201 for ADMIN; own address 200/201 vs foreign/missing address 404; enabled/disabled/unknown payment method; invalid/foreign/non-removable exclusion; aggregated stock across duplicate product lines; insufficient stock 409 with product/stock message and zero rows persisted; unavailable/deleted product; price mismatch with `precio_unitario` → 409 and zero rows; rollback when a later line fails; snapshots unaffected by later product price/name change and address update/delete (FK set null, snapshot intact).
  - `POST /pedidos/validar`: valid true/no drift with totals and shipping; stock insufficient includes `cantidad_solicitada` and `stock_disponible`; unavailable/deleted/not-found codes; aggregated duplicate lines; price increase/decrease in `cambios_precio`; `valido=false`; schema 400; 401/403; no rows written or products changed.
- Frontend: update `shared/stores/cart-store.test.ts` for `updateLinePrice`; add `shared/api/pedidos.test.ts` for endpoint calls; checkout feature tests with mocked `shared/api`: step navigation/guards (address empty state, payment selection, empty cart), validation problems & remove action, price drift accept updates cart prices and revalidates vs return to cart leaves cart and no create call, create success clears cart and renders confirmation content/actions, create failure keeps cart, router test for `/checkout` roles and placeholder links; update `CartSummary` tests for the "Iniciar checkout" link.
- Verification: run backend pytest with `TEST_DATABASE_URL`, frontend `npm test`, `npm run build`, and check `alembic upgrade head` then `alembic downgrade -1` and `alembic upgrade head` on the test database.

## Risks / Trade-offs

- [Row locks held while validating multiple lines can serialize concurrent order creations on the same products] → Keep the transaction short (no external calls, validation before inserts), lock products in sorted id order to avoid deadlocks, and accept serialization because creation does not decrement stock.
- [Stock is checked at creation but decremented only at confirmation; overselling can still happen between those states] → Required by RN-FS03/RN-FS04; `12-order-fsm` performs the atomic decrement and rollback on confirmation, and creation re-validates availability.
- [Price changes between pre-validation and creation] → Creation accepts optional `precio_unitario` and rejects mismatches with `409`; UI re-runs `/validar` and requires explicit acceptance, keeping the snapshot honest.
- [Duplicate product lines with different exclusions complicate stock checks] → Aggregate quantities per product for all checks/validations and test the aggregated case.
- [JSONB snapshot shape may evolve or lose type safety] → Document the fixed snapshot fields in schemas (`DireccionSnapshot` response model) and keep the copy explicit in the service; no dynamic keys.
- [Append-only history could be violated by future code] → Model has no `updated_at`, repository/service expose only creation, and future FSM change must insert transitions; tests assert history rows/values.
- [UI confirmation data lives only in component state; reload loses the confirmation view] → Acceptable for this change; `13` adds the canonical order detail route, and the confirmation buttons point to placeholder routes already wired under role guards.
- [Placeholder routes `/pedidos/:pedidoId` and `/pagar/:pedidoId` ship before their features] → Minimal `PlaceholderPage` routes behind the same role guard; `13`/`14` replace them without touching checkout navigation.
- [Cart price acceptance mutates persisted cart] → Add focused store action with line-identity targeting and tests; no schema/version change to `food-store-cart`.

## Migration Plan

- Deploy backend first with `alembic upgrade head` (creates `pedidos`, `detalles_pedido`, `historial_estados_pedido`; seed data unchanged), then frontend. Rollback: `alembic downgrade -1` drops the three new tables without touching identity/catalog/address tables, and reverting the frontend commit removes the checkout UI/routes; existing cart storage remains compatible.
