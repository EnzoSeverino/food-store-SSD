# Proposal

## Why

Orders can be created, confirmed by the system FSM path and inspected, but clients have no way to pay a `PENDIENTE` order through MercadoPago and no payment record exists. This change delivers the payment integration (US-045, US-046, US-047, US-048, US-072): MercadoPago Orders API payment creation from a browser-tokenized card, a signed webhook that verifies the real status and triggers system confirmation, payment status queries with retries, and the payment/result UI.

## What Changes

- Add the `Pago` entity and its reversible Alembic migration (`pagos` table): `pedido_id` FK (1:N attempts per order), `mp_payment_id` (MercadoPago order id, nullable unique), normalized `mp_status` (`pending`, `in_process`, `approved`, `rejected`, `cancelled`), `mp_status_detail`, `external_reference`, `monto`, and unique `idempotency_key`; enforce at most one active attempt per order.
- Add `POST /api/v1/pagos/crear` for authenticated owners of a `PENDIENTE` `MERCADOPAGO` order. It accepts `pedido_id` plus card-token fields (`card_token`, `payment_method_id`, `installments`, optional `issuer_id`), rejects raw card data, generates a UUID `idempotency_key`, creates the MercadoPago order with `external_reference` = order number and `x-idempotency-key`, and persists the attempt. An approved result confirms the order through the existing system FSM path; rejected/pending results keep it `PENDIENTE`.
- Add `POST /api/v1/pagos/webhook`: validates the MercadoPago signature, acknowledges `200` immediately, and processes asynchronously by querying the real order status from MercadoPago (never trusting the payload). It updates the matching attempt and only on `approved` invokes the existing `avanzar_estado()` system path (`PENDIENTE -> CONFIRMADO` + stock decrement); duplicate notifications have no additional effect.
- Add `GET /api/v1/pagos/{pedido_id}` returning the latest payment attempt (status, amount, `status_detail`, last update) with owner/management visibility.
- Allow retrying a rejected/cancelled payment by creating a new attempt with a new `idempotency_key` while keeping the previous record and the same order.
- Extend the order detail response and UI with the latest payment block and a pay/retry action.
- Replace the `/pagar/:pedidoId` placeholder with the payment page using `@mercadopago/sdk-react` CardPayment brick (card data never reaches our server, PCI SAQ-A), and add the result page `/pagar/:pedidoId/resultado` (`success`/`failure`/`pending`) with status polling and retry.
- Add backend and frontend tests for payment creation, webhook verification/idempotency/status mapping, ownership, retries, polling/result states, and the payment UI; document new `MP_*` environment variables and endpoints.

## Capabilities

### New Capabilities
- `pagos`: MercadoPago Orders API payment lifecycle — persistent payment attempts, owner-scoped creation with browser-tokenized cards, signed asynchronous webhook with real-status verification and system confirmation, status queries, retries, and the frontend payment/result experience.
- `idempotencia`: Idempotency guarantees for payments and webhooks — server-generated unique idempotency keys sent to MercadoPago, one active attempt per order, preserved attempt history, and exactly-once effects for duplicate notifications.

### Modified Capabilities
- `pedidos-consulta`: `GET /api/v1/pedidos/{id}` and the client order detail page add the latest payment attempt summary and pay/retry action (additive to the existing detail contract).

## Impact

- **Backend**: `app/modules/pagos` (model, repository, schemas, gateway adapter for the MercadoPago Python SDK, webhook signature validation, service, router), `core/uow.py` repository registration, `core/config.py` (`MP_WEBHOOK_SECRET`, optional `MP_NOTIFICATION_URL`), `main.py` router mount, `pedidos` detail response extension, Alembic migration, and `requirements.txt` (`mercadopago`).
- **APIs**: `POST /api/v1/pagos/crear` (`201`, `400`, `401`, `403`, `404`, `409`, `502`, `503`), `POST /api/v1/pagos/webhook` (public, `200` / `401`), `GET /api/v1/pagos/{pedido_id}` (`200`, `401`, `403`, `404`); `GET /api/v1/pedidos/{id}` gains `pago`.
- **Frontend**: `shared/api/pagos.ts` and `PedidoDetailResponse.pago`, new `features/payments` (queries, polling, status labels, CardPayment brick wrapper, result/status UI), `pages/pagar` (payment and result pages), router wiring, order detail payment section, and `@mercadopago/sdk-react` dependency.
- **Data/schema**: new `pagos` table via one reversible migration; `pagos` added to test table cleanup.
- **Dependencies/systems**: MercadoPago Sandbox account credentials (`MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`/`VITE_MERCADOPAGO_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`, `MP_NOTIFICATION_URL`); existing FSM system path, UoW, RBAC, RFC 7807 errors, and frontend shell. Refunds and accounting reconciliation remain out of scope.
