# Design

## Context

See `proposal.md` for motivation and `specs/pagos/spec.md`, `specs/idempotencia/spec.md`, `specs/pedidos-consulta/spec.md` for the observable contracts. Current state relevant to this change:

- `backend/app/modules/pedidos/model.py` has `Pedido` (`id BIGSERIAL`, `usuario_id`, `estado_codigo`, `forma_pago_codigo`, `direccion_snapshot`, `notas`, `costo_envio`, `total`, timestamps), `DetallePedido` and append-only `HistorialEstadoPedido`. Orders are created in `PENDIENTE` by `POST /api/v1/pedidos`.
- `backend/app/modules/pedidos/service.py` exposes `avanzar_estado(uow, *, pedido_id, nuevo_estado, actor, motivo)`; `actor=None` is the SISTEMA path restricted to `PENDIENTE -> CONFIRMADO`, decrementing aggregated stock atomically and writing history with `usuario_id = NULL`. `obtener_pedido(...)` returns the detail dict and `PedidoDetailResponse` has no payment fields yet.
- `backend/app/modules/pagos/model.py` only defines `FormaPago` (`MERCADOPAGO`, `EFECTIVO`, `TRANSFERENCIA` seeded); there is no `Pago` table, repository, service, router or migration. `core/uow.py` does not expose `pagos`. `core/config.py` already has `MP_ACCESS_TOKEN` and `MP_PUBLIC_KEY` (both default empty); `requirements.txt` has no `mercadopago` dependency yet.
- `backend/main.py` mounts routers under `/api/v1`; global handlers render `AppError` subclasses as RFC 7807, and FastAPI validation as `400`. `require_role([...])` returns `401`/`403`. Tests truncate a fixed table list in `backend/tests/conftest.py` and run Alembic against `TEST_DATABASE_URL`.
- Frontend: `app/router.tsx` has `/pagar/:pedidoId` as a `PlaceholderPage` guarded by `RequireRole(['CLIENT','ADMIN'])`; `OrderConfirmation`'s "Ir a pagar" calls `paymentStore.startCheckout(id)` and navigates there. `pages/pedidos/ui/PedidoDetallePage.tsx` renders `PedidoDetailView` + `OrderHistoryTimeline`; `pages/gestion-pedidos` shows the management detail. `shared/api/pedidos.ts` defines `PedidoDetailResponse`. `shared/config/env.ts` already parses `VITE_MERCADOPAGO_PUBLIC_KEY` into `AppEnv.mpPublicKey` but nothing consumes it. `package.json` has `@mercadopago/sdk-js` but not `@mercadopago/sdk-react`; `payment-store.ts` is the legacy transient store and is left unchanged.
- Source conflicts resolved in this design:
  - **Orders API vs Payments API.** US-045, the roadmap and `docs/Descripcion.txt` specify MercadoPago Checkout API with the Orders API (`/v1/orders`); the Integrador v5 flow and FR-11 names (`mp_payment_id`, `mp_status` with `approved`/`rejected`/`pending`) reflect the older Payments API. The current official Python SDK (`mercadopago` 3.7.0, Dec 2026) recommends Orders API (`sdk.order().create/get`) and provides `mercadopago.webhook.WebhookSignatureValidator`. This change uses the Orders API and normalizes its statuses to the canonical vocabulary already required by US-046/US-047.
  - **`mp_payment_id` type.** ERD declares `BIGINT`, but Orders API identifiers are opaque strings (for example `ORD...`). The column keeps the roadmap name `mp_payment_id` as `VARCHAR(64)` nullable unique, storing the MercadoPago order id.
  - **`external_reference` semantics and uniqueness.** The ERD asks for "UUID del Pedido" and declares it unique, while `Pedido` has only a numeric `BIGINT` id and RN-PA08 requires 1:N attempts per order. `external_reference` is therefore `str(pedido.id)` (the public order number), not unique per attempt; mapping from a notification uses `mp_payment_id` and the active-attempt invariant instead.
  - **Webhook path.** US-046 notes `/api/webhooks/mercadopago`; the roadmap and Integrador define `POST /api/v1/pagos/webhook`. The roadmap path is used.
  - **Return URLs.** US-072 mentions `success_url`/`failure_url`/`pending_url` from Checkout Pro redirect flows. Because the CardPayment brick/Orders API flow stays inside the app, the equivalent success/failure/pending experience is an in-app route `/pagar/:pedidoId/resultado` backed by canonical payment status.
  - **Webhook resource type.** Orders API notifications carry the MercadoPago order resource id in `data.id`. The endpoint validates the signature, acknowledges `200`, and queries the real order through `sdk.order().get(data.id)` for order notifications; notifications for other resource types are acknowledged and ignored.

## Goals / Non-Goals

**Goals:**
- Persist payment attempts (`Pago`) with canonical statuses, amounts and MercadoPago identifiers, with a reversible migration.
- Create MercadoPago orders from browser-tokenized cards only, guarded by ownership, order state, payment method and one-active-attempt rules.
- Process webhooks asynchronously with signature validation and real-status lookup, confirming orders exclusively through the existing SISTEMA FSM path.
- Provide contextual payment status queries, retry support without new orders, order-detail payment summary and payment/result UI with polling.
- Keep MercadoPago behind a gateway adapter so services and routes are testable without network access.

**Non-Goals:**
- Refunds, chargebacks, accounting reconciliation or automatic cancellation after `cancelled` payments.
- MercadoPago Preferences/Checkout Pro redirect flows, QR or cash payment methods.
- Storing, logging or forwarding raw card data; only card tokens cross our API.
- Changes to order creation, FSM transitions, stock logic or existing history contracts.
- Changing `paymentStore` persistence/fields or adding a durable job queue for webhook processing.
- Payment configuration/admin panels (`17-system-config`) or additional payment methods.

## Decisions

### 1. `Pago` model, repository and reversible migration

- Extend `backend/app/modules/pagos/model.py` with `Pago(TimestampMixin, table=True)` (`__tablename__ = "pagos"`):
  - `id BIGSERIAL PK`.
  - `pedido_id BIGINT NOT NULL` FK `pedidos.id ON DELETE CASCADE`, indexed.
  - `mp_payment_id VARCHAR(64) NULL UNIQUE` — MercadoPago Order id returned by Orders API.
  - `mp_status VARCHAR(30) NOT NULL DEFAULT 'pending'` with `CHECK (mp_status IN ('pending','in_process','approved','rejected','cancelled'))`.
  - `mp_status_detail VARCHAR(255) NULL` — raw status detail for rejection messaging.
  - `external_reference VARCHAR(100) NOT NULL`, indexed.
  - `monto NUMERIC(10,2) NOT NULL CHECK (monto >= 0)` — order total snapshot at attempt creation.
  - `idempotency_key VARCHAR(100) NOT NULL UNIQUE`.
  - `created_at`/`updated_at` via the existing `TimestampMixin`.
  - Partial unique index `uq_pagos_pedido_intento_activo` on `(pedido_id)` `WHERE mp_status IN ('pending','in_process')` as a database backstop for one active attempt per order.
- Add `PagoRepository(BaseRepository[Pago])` in `backend/app/modules/pagos/repository.py`: `list_by_pedido(pedido_id)`, `get_latest_by_pedido(pedido_id)` (ordered `created_at DESC, id DESC`), `get_by_mp_payment_id(value)`, `get_by_mp_payment_id_for_update(value)`, `get_for_update(pago_id)`, `get_active_for_pedido(pedido_id, *, for_update=False)` (statuses `pending`/`in_process`). Register `self.pagos: PagoRepository` in `UnitOfWork` (enter and annotations).
- Migration `backend/alembic/versions/f6a7b8c9d0e1_create_pagos_table.py` (revision after `e5f6a7b8c9d0`): create table, indexes (pedido_id, external_reference, unique mp_payment_id, unique idempotency_key, partial unique active attempt), downgrade drops indexes then table. `FormaPago` remains untouched.
- Add `"pagos"` to the table list and TRUNCATE order in `backend/tests/conftest.py` (before `pedidos`).
- Rationale: separate attempts table preserves retry history (RN-PA08) and gives the webhook a stable row to lock. Alternative: store a single payment row on `Pedido` — rejected because retries must preserve previous attempts and US-047 expects an amount/status record per attempt.

### 2. MercadoPago gateway adapter and status normalization

- New `backend/app/modules/pagos/gateway.py`:
  - `@dataclass(frozen=True) class MercadoPagoOrderResult`: `id: str`, `status: str` (canonical), `status_detail: str | None`, `external_reference: str | None`, `monto: Decimal | None`.
  - `class MercadoPagoGatewayError(Exception)` and `class MercadoPagoNotConfiguredError(Exception)`.
  - `class MercadoPagoGateway(Protocol)` with `async crear_orden(*, pedido_id: int, monto: Decimal, idempotency_key: str, card_token: str, payment_method_id: str, installments: int, issuer_id: str | None, payer_email: str) -> MercadoPagoOrderResult` and `async obtener_orden(order_id: str) -> MercadoPagoOrderResult | None`.
  - `MercadoPagoSdkGateway(access_token, notification_url=None)` implementing the protocol with `mercadopago.SDK(access_token)`; `mercadopago.config.RequestOptions()` with `custom_headers={"x-idempotency-key": idempotency_key}`; payload shaped as:
    ```python
    {
      "type": "online",
      "total_amount": f"{money(monto)}",
      "external_reference": str(pedido_id),
      "payer": {"email": payer_email},
      "transactions": {"payments": [{
        "amount": f"{money(monto)}",
        "payment_method": {
          "id": payment_method_id, "type": "credit_card",
          "token": card_token, "installments": installments,
          **({"issuer_id": issuer_id} if issuer_id else {}),
        },
      }]},
      **({"notification_url": notification_url} if notification_url else {}),
    }
    ```
    Calls `sdk.order().create(payload, request_options)` and `sdk.order().get(order_id)` inside `asyncio.to_thread(...)` because the SDK is synchronous; parses `result["response"]` and returns `MercadoPagoOrderResult`; wraps transport/5xx/parse failures in `MercadoPagoGatewayError`; `None`/404 from `get` returns `None`.
  - Status normalization helper `normalize_mp_status(raw_status: str | None) -> str` mapping Orders API values (`processed` → `approved`, `failed` → `rejected`, `canceled`/`cancelled` → `cancelled`, `expired` → `cancelled`, `pending` → `pending`, `action_required`/`in_process` → `in_process`, unknown/empty → `pending`). Raw `status_detail` is preserved.
  - `get_mercadopago_gateway()` FastAPI dependency returning `MercadoPagoSdkGateway` from settings, raising `MercadoPagoNotConfiguredError` when `MP_ACCESS_TOKEN` is empty. Tests override this dependency with a fake gateway.
- Settings additions in `core/config.py`: `MP_WEBHOOK_SECRET: str = ""`, `MP_NOTIFICATION_URL: str = ""`. Update `backend/.env.example` and README with `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`, `MP_NOTIFICATION_URL`.
- `requirements.txt`: add `mercadopago>=3.7,<4` (Orders API + `WebhookSignatureValidator`).
- Rationale: normalization in the adapter keeps the service/domain on the canonical statuses required by specs, and the Protocol keeps route/service tests deterministic and network-free. Alternative: call the SDK directly in the service — rejected because tests would need HTTP mocking and status vocabulary would leak into domain logic.

### 3. Payment creation flow (`POST /api/v1/pagos/crear`)

- Router `backend/app/modules/pagos/router.py` with prefix `/pagos`; `POST /crear` guarded by `require_role(["CLIENT", "ADMIN"])`.
- Request schema `CrearPagoRequest(BaseSchema)` (`extra="forbid"`): `pedido_id: StrictIntField(gt=0)`, `card_token: str(min_length=1, max_length=512)`, `payment_method_id: str(min_length=1, max_length=50)`, `installments: StrictIntField(default=1, ge=1, le=36)`, `issuer_id: str | None(max_length=50)`. Unknown fields — including `card_number`, `cvv`, `expiration`, `idempotency_key` — fail with `400`.
- Response schema `PagoRead(BaseSchema)`: `id`, `pedido_id`, `mp_payment_id`, `mp_status`, `mp_status_detail`, `external_reference`, `monto` (two-decimal float serializer), `created_at`, `updated_at`. Response model `PagoResponse = PagoRead`.
- `crear_pago(uow_factory, gateway, *, actor, data)` service flow:
  1. Ensure gateway is configured before any write (`MercadoPagoNotConfiguredError` → `503` problem envelope, no attempt).
  2. UoW #1: lock order with `uow.pedidos.get_by_id_for_update(data.pedido_id)`; missing → `404`; `pedido.usuario_id != actor.id` → `403` (owners only, even for `ADMIN`); `estado_codigo != "PENDIENTE"` → `409`; `forma_pago_codigo != "MERCADOPAGO"` → `400` field error on `forma_pago_codigo`; if `uow.pagos.get_active_for_pedido(...)` finds a `pending`/`in_process` row → `409`. Create `Pago(pedido_id, external_reference=str(pedido.id), idempotency_key=str(uuid4()), mp_status="pending", monto=pedido.total)`. Lock + partial unique index serialize concurrent submissions for the same order and the second receives `409` (IntegrityError mapped to `409`).
  3. Call `gateway.crear_orden(...)` outside the database transaction (with `total`, `idempotency_key`, card token fields, payer email from the order owner, `external_reference=str(pedido.id)`).
  4. If the gateway raises `MercadoPagoGatewayError`: UoW updates the attempt to `mp_status="rejected"`, `mp_status_detail="gateway_error"` and the router returns `502` problem envelope. The order stays `PENDIENTE`, allowing a retry.
  5. UoW #2: lock the `Pago` row (`get_for_update`), update `mp_payment_id`, `mp_status = result.status`, `mp_status_detail = result.status_detail`. Commit. If `result.status == "approved"`, call `confirmar_pedido_por_pago(pedido_id)` in its own UoW: lock the order, and only if it is still `PENDIENTE` call `avanzar_estado(uow, pedido_id=..., nuevo_estado="CONFIRMADO", actor=None)`. `ConflictError` (for example insufficient stock) is caught and logged so the attempt stays `approved` while the order/history/stock remain unchanged.
  6. Return `PagoResponse` with HTTP `201`.
- Pre-creating the `pending` attempt before the external call makes the row available to a racing webhook (looked up by active attempt for `external_reference`) and enforces single active attempt without holding a database lock across network I/O. Alternative: insert after MercadoPago responds (Integrador figure) — rejected because a fast webhook could arrive before the insert and no row would map it, and concurrent double submits could create two MercadoPago orders.
- `POST /pagos/crear` synchronous `approved` confirmation keeps sandbox/local flows working even when the webhook cannot reach localhost; the later webhook is a no-op (Decision 5).

### 4. Webhook endpoint, signature validation and async processing

- Public route `POST /api/v1/pagos/webhook` in the same router (no `require_role`), accepting `request: Request` and `background_tasks: BackgroundTasks`.
- Signature validation (`pagos/webhook.py` or in gateway module) wraps `mercadopago.webhook.WebhookSignatureValidator.validate(x_signature=request.headers.get("x-signature"), x_request_id=request.headers.get("x-request-id"), data_id=query_or_body_data_id, secret=settings.MP_WEBHOOK_SECRET, tolerance_seconds=300)`. `InvalidWebhookSignatureError` or missing signature → `401` problem envelope and no scheduling. Empty `MP_WEBHOOK_SECRET` is treated as misconfiguration (`503`) and never processes.
- Resource id: read `data.id` from the query string first (MercadoPago sends it there), falling back to the JSON body `data.id`. `type`/`topic` from body or query. Only order-resource notifications (`type` absent or in `{"order","payment"}`) with a non-empty resource id are scheduled; unsupported/malformed notifications return `200 {"status": "ok"}` without work.
- Respond `200 {"status": "ok"}` immediately and schedule `procesar_notificacion_pago(resource_id)` via `BackgroundTasks`, which opens its own `UnitOfWork` and gateway instance (request-scoped session is not reused).
- `procesar_notificacion_pago`:
  1. `result = await gateway.obtener_orden(resource_id)`; `None` → return (unknown resource, no changes). Always use `result.status`/`status_detail`, never the payload status.
  2. Resolve attempt: UoW looks up `uow.pagos.get_by_mp_payment_id_for_update(result.id)`; if not found and `result.external_reference` parses as an order id, lock the order and use `uow.pagos.get_active_for_pedido(pedido_id, for_update=True)` (covers the race before `mp_payment_id` was persisted). If still none → return.
  3. Locked-state idempotency: if `pago.mp_payment_id == result.id` and `pago.mp_status == result.status` and `pago.mp_status_detail == result.status_detail`, skip writes. Otherwise update `mp_payment_id`, `mp_status`, `mp_status_detail`. Commit (separate UoW).
  4. If `result.status == "approved"`, call `confirmar_pedido_por_pago(pedido_id)`: new UoW, lock order, if `PENDIENTE` call `avanzar_estado(actor=None)`; else no-op. Handle `ConflictError` by logging and leaving order unchanged. This path is shared by creation and webhook.
  5. Duplicate or concurrent notifications: both deliveries serialize on the `Pago` row/order lock; only one sees `PENDIENTE`, so the FSM transition (stock decrement + history row) happens once and the other is a no-op. No separate webhook-events table is added; the stored attempt state plus locked checks satisfies idempotency. Alternative: `webhook_events` table keyed by notification id — rejected for this scope because state-based idempotency is already required and sufficient; can be added later for audit/replay.
- Background task failures are caught/logged; the endpoint has already acknowledged `200` per US-046. Polling on the result page reads our canonical DB state, which is updated by the background task or synchronous creation path.

### 5. Payment status query and order detail extension

- `GET /api/v1/pagos/{pedido_id}` guarded by `require_role(["CLIENT", "PEDIDOS", "ADMIN"])`. Service `obtener_pago(uow, pedido_id, actor)`:
  - Load order; missing → `404`. Visibility: manager roles (`PEDIDOS`/`ADMIN`) any order; `CLIENT` only `pedido.usuario_id == actor.id` else `403` (same rule as order detail).
  - Return `uow.pagos.get_latest_by_pedido(pedido_id)`; `None` → `404` ("Payment not found").
- `PagoRead` reused in `PedidoDetailResponse.pago: PagoRead | None` (`backend/app/modules/pedidos/schemas.py` imports it from `app.modules.pagos.schemas`). `obtener_pedido` calls `uow.pagos.get_latest_by_pedido(pedido_id)` and adds `"pago": pago_dict or None` (serialize amount with `money`). Existing detail authorization/fields are unchanged; if no attempts `pago` is `null`.
- `GET /api/v1/pagos/{pedido_id}` returns the latest attempt; older attempts remain in the database for history and are not exposed as a list in this change.

### 6. Frontend payments feature, pages and routing

- `frontend/src/shared/api/pagos.ts`: types `PagoStatus` (`pending|in_process|approved|rejected|cancelled`), `CrearPagoPayload` (`pedido_id`, `card_token`, `payment_method_id`, `installments?`, `issuer_id?`), `PagoResponse` (`id`, `pedido_id`, `mp_payment_id`, `mp_status`, `mp_status_detail`, `external_reference`, `monto`, `created_at`, `updated_at`); `crearPago(payload)` → `POST /pagos/crear`; `getPago(pedidoId)` → `GET /pagos/{pedidoId}`. Re-export from `shared/api/index.ts`; add `pago: PagoResponse | null` to `PedidoDetailResponse` in `shared/api/pedidos.ts`.
- New feature `frontend/src/features/payments/` (FSD, no imports from pages):
  - `model/payment-status.ts`: labels/helpers for canonical statuses (`pending`, `in_process`, `approved`, `rejected`, `cancelled`), terminal check (`approved|rejected|cancelled`), result mapping (`approved` → success; `rejected|cancelled` → failure; `pending|in_process` → pending), retry eligibility (`rejected|cancelled`).
  - `model/use-payments.ts`: `pagoQueryKey(pedidoId) => ['pagos', pedidoId]`; `usePago(pedidoId, { polling?: boolean })` (TanStack Query, `refetchInterval` 3000 ms while polling and `mp_status` is `pending`/`in_process`, stops on terminal status/error); `useCrearPago()` mutation invalidating `['pagos', pedidoId]` and the `['pedidos']` prefix on success so order detail state refreshes after confirmation.
  - `ui/CardPaymentPanel.tsx`: reads `mpPublicKey` from `loadEnv()` (missing → explicit configuration message, no brick); renders `CardPayment` from `@mercadopago/sdk-react` with `initialization={{ publicKey }}`, `onSubmit` mapping brick `formData` to `crearPago({ pedido_id, card_token: formData.token, payment_method_id: formData.payment_method_id, installments: formData.installments, issuer_id: formData.issuer_id })` and `onReady`/`onError` states; disables interaction while pending; shows API errors; never renders raw card inputs owned by our app.
  - `ui/PaymentResultView.tsx`: presentational success/failure/pending result with status detail, amount, last update, retry action (callback/link) and order state; used by the result page.
  - `ui/PaymentStatusSection.tsx`: compact payment block for order detail (`PaymentStatusSection({ pedido, pago, showAction })`) showing latest status, amount, last update and a pay/retry link to `/pagar/:pedidoId` for `PENDIENTE` `MERCADOPAGO` orders (label "Pagar ahora" when no attempts, "Reintentar pago" after `rejected`/`cancelled`).
  - `index.ts` public exports.
- `frontend/src/pages/pagar/`:
  - `PagarPage`: parses `pedidoId`, loads `usePedidoDetail(pedidoId)`; guards invalid id/loading/error; if order not `PENDIENTE` shows a closed-order message; if `forma_pago_codigo !== 'MERCADOPAGO'` shows that card payment is not applicable; otherwise shows order amount/summary and `CardPaymentPanel`, navigating to `/pagar/${pedidoId}/resultado` on `201`.
  - `PagoResultadoPage`: parses id, loads `usePago(pedidoId, { polling: true })` and `usePedidoDetail(pedidoId)`; renders loading/error/not-found states and `PaymentResultView`; success includes the order's updated `estado_codigo`; failure/cancelled shows `mp_status_detail` and retry link to `/pagar/${pedidoId}`; pending/in_process shows waiting message while polling; invalid id/error alerts; no automatic new attempt creation on retry navigation.
- `frontend/src/app/router.tsx`: import `PagarPage`/`PagoResultadoPage`; replace the `/pagar/:pedidoId` placeholder with `<PagarPage />` and add `/pagar/:pedidoId/resultado` with `<PagoResultadoPage />` inside the existing `RequireRole roles={['CLIENT','ADMIN']}` block. Keep `OrderConfirmation` unchanged (`paymentStore.startCheckout` + navigate) and leave `payment-store.ts` fields untouched.
- `pages/pedidos/ui/PedidoDetallePage.tsx` and `pages/gestion-pedidos/ui/GestionPedidosPage.tsx`: render `PaymentStatusSection` with `detail.pago`; management view shows status without pay action (only the owning client pays) or with a link as appropriate. `PedidoDetailView` itself stays payment-agnostic.
- `package.json`: add `@mercadopago/sdk-react` (keep the existing `@mercadopago/sdk-js` untouched). `shared/config/env.ts` already returns `mpPublicKey`; add a small accessor if needed (`getMpPublicKey()` using `loadEnv()`) and tests for missing/whitespace handling.
- Rationale: FSD feature boundary keeps payment logic isolated from `order-visibility`; pages compose both. Result state derives from the canonical `GET /pagos/{pedido_id}` rather than URL params, so refresh/revisit works. Alternative: put CardPayment inside `OrderConfirmation` — rejected because payment is a separate route/flow already wired in `router.tsx`.

### 7. Testing and verification

- Backend (`backend/tests/modules/pagos/`):
  - Fixtures: seed catalogs/users/orders/products (reuse `tests/modules/pedidos/conftest.py` helpers or a local conftest), fake gateway implementing the protocol, HMAC signature helper for `x-signature` (`ts=<ms>,v1=<hex>`) with test secret, app override of `get_mercadopago_gateway`.
  - Schema tests: valid payload; unknown/raw card fields (`card_number`, `cvv`, `expiration`, `idempotency_key`) → `400`; missing fields; amount/installment bounds.
  - Creation tests: `201` approved confirms order and decrements stock + `SISTEMA` history; pending/rejected keep `PENDIENTE`; `401`; `403` STOCK/PEDIDOS/foreign owner; `404` unknown order; `409` non-pending order and active attempt; `400` non-MERCADOPAGO; gateway error → `502` with rejected attempt; unconfigured gateway → `503`; retry after rejected creates a new attempt with a new key and preserves the old one; concurrent creation serializes (one `201`, one `409`).
  - Webhook tests: invalid/missing signature `401` without changes; valid signature `200` and background processing; payload status ignored vs gateway real status; approved → confirmation/stock/history; rejected/pending/in_process/cancelled → attempt updated, order unchanged; unknown resource ignored; approved on cancelled/non-pending order leaves order unchanged; duplicate and concurrent deliveries confirm once (one history row, stock decremented once); webhook race before `mp_payment_id` persistence resolves via active attempt/external_reference.
  - Query/detail tests: `GET /pagos/{pedido_id}` owner/managers `200`, foreign client and STOCK `403`, unauth `401`, unknown order/no attempts `404`, latest attempt chosen; `GET /pedidos/{id}` includes `pago` or `null`.
  - Migration checks: `alembic upgrade head` and `downgrade -1` against the test database (existing session fixture applies migrations).
- Frontend:
  - `shared/api/pagos.test.ts` for paths/payloads; `env.test.ts` for `mpPublicKey`; update `shared/api/pedidos.test.ts`/types if needed.
  - Feature tests with mocked `@mercadopago/sdk-react` (`CardPayment` stub invoking `onSubmit` with token data) and mocked API: payload mapping (no raw card fields), errors, loading, missing public key; payment status helpers/query polling options/terminal stop; result view success/failure/pending/retry; status section labels/actions.
  - Page tests: `pages/pagar` payment states and navigation, non-MP/non-pending states; result page polling/success/failure/pending/retry/error; `PedidoDetallePage`/`GestionPedidosPage` payment block; router tests for `/pagar/:pedidoId` and `/pagar/:pedidoId/resultado` guards and rendering (no placeholder).
- Verification: backend `pytest` with `TEST_DATABASE_URL`, frontend `npm test`, `npm run typecheck`, `npm run build`, `openspec validate 14-payments-mercadopago --strict`, and README/env documentation updated.

## Risks / Trade-offs

- [Orders API status vocabulary differs from the legacy approved/rejected wording] → Mapping is isolated in the gateway normalization with tests for every mapped status; UI and DB use canonical statuses.
- [`external_reference` is not unique across attempts] → Webhook resolution uses `mp_payment_id` first and the single active attempt (`external_reference` → order) as fallback; retries remain linkable without a unique constraint.
- [Webhook can arrive before `mp_payment_id` is persisted] → The attempt row is pre-created in `pending` with `external_reference`; the webhook resolves the active attempt and fills in `mp_payment_id`.
- [Gateway timeout after MercadoPago created the order] → The attempt is marked `rejected` with `gateway_error` and the response is `502`; a retry uses a new key/order, so an ambiguous failure could still create a second MercadoPago order. Reconciliation is out of scope; logs carry the idempotency key for follow-up.
- [Approved payment cannot be confirmed (order cancelled or stock insufficient)] → The attempt records `approved` while the order/history/stock remain unchanged; the spec documents this and manual reconciliation/refund is out of scope.
- [FastAPI `BackgroundTasks` is in-process and not durable] → Processing is idempotent and re-queryable; a future queue can replace the scheduling without changing the contract. Webhook always answers `200` per US-046.
- [MercadoPago SDK is synchronous] → Calls run via `asyncio.to_thread` inside the adapter; tests use the fake gateway so no network calls occur.
- [Concurrent payment creation] → Order row lock plus partial unique active-attempt index prevents double MercadoPago orders; `IntegrityError` maps to `409`.
- [`@mercadopago/sdk-react` compatibility with React 19 and test environment] → Pin/verify at apply time and mock the brick in Vitest; the page degrades with an explicit message if the public key/brick is unavailable.
- [Polling load on result page] → Poll only while `pending`/`in_process`, stop on terminal states, and reuse TanStack Query caching.

## Migration Plan

- Deploy backend first: add the `mercadopago` dependency, settings/env variables, migration `pagos`, UoW registration, gateway/service/router, and detail extension. Run `alembic upgrade head`; verify `alembic downgrade -1` removes `pagos` without touching orders.
- Deploy frontend next (new routes/feature require the payment endpoints). Existing order creation, FSM, history and checkout confirmation behavior remain unchanged.
- Rollback: revert backend/frontend code and run `alembic downgrade -1` to drop the `pagos` table; no existing table or order data is modified, so orders remain valid. MercadoPago orders created before rollback are external and out of scope.
- Configuration: `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`, `MP_NOTIFICATION_URL` (backend) and `VITE_MERCADOPAGO_PUBLIC_KEY` (frontend); default local sandbox values documented in `.env.example`.
