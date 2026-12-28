# pagos Specification

## Purpose

Integrates MercadoPago Checkout API (Orders API) payments: persisted payment attempts per order, browser-tokenized card payment creation, signed asynchronous webhook processing with real-status verification and automatic order confirmation, status queries, retries, and the payment/result UI.

## Requirements

### Requirement: Payment attempt persistence

The system SHALL persist each payment attempt linked to an order (1:N) with its MercadoPago order identifier, normalized status (`pending`, `in_process`, `approved`, `rejected`, `cancelled`), optional status detail, `external_reference`, amount, additive incidence fields (`requiere_reembolso`, `incidencia_motivo`), and timestamps. A partial unique index MUST allow at most one `approved` attempt per order (`uq_pagos_pedido_aprobado`). Previous attempts MUST remain stored when a new attempt is created.

#### Scenario: Attempt persisted with canonical fields
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order with total `2550.00`
- **WHEN** a payment attempt is created
- **THEN** a payment row exists for that order with `monto = 2550.00`, `external_reference` identifying the order, a MercadoPago order id, and a normalized `mp_status`

#### Scenario: Previous attempts are preserved
- **GIVEN** an order with a rejected payment attempt
- **WHEN** the client starts a new attempt
- **THEN** both payment rows remain stored for the order, ordered by creation

### Requirement: Payment creation request contract

The system SHALL expose `POST /api/v1/pagos/crear` (rate-limited to `10/minute` per client IP) accepting `pedido_id`, `card_token`, `payment_method_id`, optional `payment_type_id` (`credit_card` default, `debit_card`, or `prepaid_card`), optional `installments`, and optional `issuer_id`. It MUST reject missing required fields or unknown fields (including any raw card number, CVV, or expiry field) with `400` field errors and create no attempt.

#### Scenario: Token-only payload accepted
- **GIVEN** an authenticated owner of a `PENDIENTE` `MERCADOPAGO` order
- **WHEN** the client posts a valid `pedido_id` and browser-generated card token fields
- **THEN** the request is accepted and no raw card data is stored

#### Scenario: Raw card data rejected
- **WHEN** a request includes `card_number`, `cvv`, or `expiration` fields
- **THEN** the system responds `400` with field errors and creates no payment attempt

### Requirement: Payment creation eligibility and authorization

`POST /api/v1/pagos/crear` SHALL require a valid Bearer token with role `CLIENT` or `ADMIN`, and the order MUST belong to the caller. Only `PENDIENTE` orders whose payment method is `TARJETA` or `MERCADOPAGO` are payable via card; other states MUST respond `409`, other payment methods `400`, unknown orders `404`, and other owners `403`.

#### Scenario: Unauthenticated or non-client role denied
- **WHEN** a request without a token or with only `STOCK` or `PEDIDOS` calls payment creation
- **THEN** the system responds `401` for missing authentication and `403` for disallowed roles

#### Scenario: Non-pending order rejected
- **GIVEN** an owned order in `CONFIRMADO`, `ENTREGADO`, or `CANCELADO`
- **WHEN** the client attempts to create a payment
- **THEN** the system responds `409` and creates no payment attempt

#### Scenario: Non-MercadoPago order rejected
- **GIVEN** an owned `PENDIENTE` order with `forma_pago_codigo` `EFECTIVO` or `TRANSFERENCIA`
- **WHEN** the client calls payment creation
- **THEN** the system responds `400` referencing the payment method and creates no attempt

#### Scenario: Foreign order rejected
- **GIVEN** an order owned by another user
- **WHEN** an authenticated `CLIENT` calls payment creation for it
- **THEN** the system responds `403` and creates no attempt

### Requirement: MercadoPago order creation and attempt result

For an eligible order, the system SHALL revalidate sufficient stock and absence of an existing `approved` payment inside UoW #1 before calling MercadoPago (responding `409` if either check fails), then create a MercadoPago order for the order total using the card token, `payment_type_id`, the order's `external_reference`, the payer's email, and a server-generated idempotency header. It MUST persist the attempt monotonically (never downgrading a terminal state such as an `approved` payment already persisted by a racing webhook) and respond `201`. On definite gateway failures (e.g., 4xx/rejection), the attempt is marked `rejected` (`gateway_error`) and the API responds `502`. On ambiguous timeouts or network errors where the provider may have processed the charge, the attempt MUST remain `in_process` (`gateway_timeout_pending_reconciliation`) to prevent double charges, and the API responds `502`. An `approved` result MUST confirm the order through the system path; `rejected`, `pending`, `in_process`, and `cancelled` MUST leave the order `PENDIENTE`.

#### Scenario: Approved payment confirms the order
- **GIVEN** an eligible `PENDIENTE` order with sufficient product stock
- **WHEN** MercadoPago returns an approved order for the attempt
- **THEN** the system responds `201` with an approved attempt and the order becomes `CONFIRMADO` with its stock decremented and a `SISTEMA` history record

#### Scenario: Pending or rejected result keeps order pending
- **WHEN** MercadoPago returns `pending`, `in_process`, or `rejected` for the attempt
- **THEN** the system responds `201` with that attempt status and the order remains `PENDIENTE` without stock changes

#### Scenario: Gateway failure
- **WHEN** the MercadoPago gateway fails or is unavailable while creating the order
- **THEN** the system responds `502` with the standard error envelope, records the failed attempt as `rejected` with a failure detail, and leaves the order `PENDIENTE`

#### Scenario: MercadoPago not configured
- **WHEN** the server has no MercadoPago access token configured
- **THEN** payment creation responds `503` and creates no attempt

### Requirement: Payment webhook signature validation

`POST /api/v1/pagos/webhook` SHALL be public and MUST validate the MercadoPago signature using the configured webhook secret, the `x-signature` and `x-request-id` headers, and the notification `data.id`. Missing or invalid signatures MUST respond `401` with the standard error envelope and MUST NOT persist or update any event, payment or order. Valid notifications carrying a `resource_id` MUST be durably persisted in `webhook_events` **before** returning `200 OK` with `{ "status": "ok" }`, tracking processing status (`pending`, `processing`, `processed`, `failed`, `ignored`), attempts and `last_error`.

#### Scenario: Invalid signature rejected
- **WHEN** a notification has a missing, malformed, or mismatched signature
- **THEN** the system responds `401` and no payment or order changes

#### Scenario: Valid signature acknowledged immediately
- **GIVEN** a notification with a valid MercadoPago signature
- **WHEN** the webhook receives it
- **THEN** the system responds `200` with `{ "status": "ok" }` before processing the payment status asynchronously

### Requirement: Checkout Pro preference endpoint

The system SHALL expose `POST /api/v1/pagos/preferencia` (rate-limited to `10/minute`) accepting `{ pedido_id }` (`BaseSchema(extra="forbid")`) for `CLIENT` and `ADMIN` owners of a `PENDIENTE` `MERCADOPAGO` order. It MUST validate order existence (`404`), ownership (`403`), pending state (`409`), `MERCADOPAGO` method (`400`), absence of approved payment (`409`), and sufficient stock (`409`). When an active attempt exists with `mp_status_detail = "checkout_pro_pending"` and `mp_payment_id IS NULL`, it MUST reuse that attempt so the client can reopen Checkout Pro; other active attempts MUST respond `409`. When `MP_NOTIFICATION_URL` is configured, the preference `notification_url` MUST ensure `source_news=webhooks` is present (preserving existing query parameters and never duplicating it). It creates a MercadoPago Checkout Pro preference returning `201` with `{ pago, preference_id, init_point, sandbox_init_point }`.

#### Scenario: Create Checkout Pro preference
- **GIVEN** an owned `PENDIENTE` `MERCADOPAGO` order with sufficient stock
- **WHEN** the client posts `{ pedido_id }` to `/api/v1/pagos/preferencia`
- **THEN** the system responds `201` with the pending `pago` (`checkout_pro_pending`), `preference_id`, `init_point`, and optional `sandbox_init_point`

### Requirement: Payment synchronization endpoint

The system SHALL expose `POST /api/v1/pagos/{pedido_id}/sincronizar` (rate-limited to `20/minute`) for owning `CLIENT` users and `PEDIDOS`/`ADMIN` roles (`403` for foreign clients and `STOCK`, `401` unauthenticated, `404` for unknown orders or orders without attempts, `503` when MercadoPago is not configured, `502` on provider timeout or error). If the latest attempt is already in a terminal state (`approved`, `rejected`, `cancelled`), it MUST return `200` with the stored payment without calling MercadoPago. If the latest attempt is active (`pending` or `in_process`), it MUST query the real status from MercadoPago—using `buscar_ultimo_pago_por_referencia(str(pedido_id))` (ordered by `date_created desc`, prioritizing `approved` over newer non-approved attempts) when `mp_payment_id` is `None` or `mp_status_detail = "checkout_pro_pending"`, or `obtener_orden` (with fallback to `obtener_pago`) otherwise—and apply the exact same locked (`FOR UPDATE` on the order row first), validated (`external_reference`, `monto`), monotonic, and idempotent confirmation path used by webhooks. When MercadoPago returns no payments for that reference, the endpoint MUST return `200` with the current stored payment unchanged.

#### Scenario: Sync confirms approved Checkout Pro payment without webhook
- **GIVEN** an owned `PENDIENTE` `MERCADOPAGO` order with a `checkout_pro_pending` attempt and an approved payment in MercadoPago matching `external_reference` and `monto`
- **WHEN** the caller posts to `/api/v1/pagos/{pedido_id}/sincronizar`
- **THEN** the system responds `200` with the `approved` payment, confirms the order as `SISTEMA`, and decrements stock once

#### Scenario: Sync with no payments yet returns current pending state
- **GIVEN** a `checkout_pro_pending` attempt with no matching payments in MercadoPago
- **WHEN** the caller posts to `/api/v1/pagos/{pedido_id}/sincronizar`
- **THEN** the system responds `200` with the unchanged `pending` attempt and leaves the order and stock untouched

### Requirement: Webhook real-status verification and status updates

Webhook processing MUST query MercadoPago for the notified resource and use the real returned status, never the notification payload status. It MUST support both `type="order"` (via Orders API `obtener_orden` for embedded `TARJETA` payments) and `type="payment"` (via Payments API `obtener_pago` for Checkout Pro payments). Unrecognized statuses from MercadoPago MUST raise a gateway error (never silently fall back to `pending`). Before updating a payment attempt, processing MUST verify that `external_reference == str(pago.pedido_id)` and, for `approved`, that `monto == pago.monto`. State updates MUST be monotonic: terminal states (`rejected`, `cancelled`) MUST NOT transition, and `approved` MUST NOT be downgraded except to `cancelled` when MercadoPago reports `refunded` or `charged_back` (preserving the reason in `mp_status_detail`). `approved` MUST trigger system confirmation; `rejected`, `pending`, `in_process`, and `cancelled` MUST update the attempt and leave the order unchanged. Unknown or invalid resources MUST be recorded as `ignored` without changing orders.

#### Scenario: Payload status is not trusted
- **GIVEN** a valid notification whose payload says `approved`
- **WHEN** the MercadoPago query returns `rejected`
- **THEN** the attempt is stored as `rejected` and the order remains `PENDIENTE`

#### Scenario: Approved webhook confirms pending order
- **GIVEN** a valid notification for an attempt of a `PENDIENTE` order
- **WHEN** the MercadoPago query returns `approved`
- **THEN** the attempt is `approved`, the order becomes `CONFIRMADO` through the system path, stock is decremented, and the history actor is `SISTEMA`

#### Scenario: Rejected or pending webhook updates payment only
- **WHEN** the MercadoPago query returns `rejected`, `pending`, `in_process`, or `cancelled`
- **THEN** the attempt stores that normalized status and detail, and the order remains `PENDIENTE` without stock or history changes

#### Scenario: Unknown notification ignored
- **WHEN** a valid notification references a resource that does not match any stored attempt
- **THEN** the system responds `200` and changes no payment or order

### Requirement: System confirmation failures are isolated

When an approved payment targets an order that cannot be system-confirmed (for example, it is no longer `PENDIENTE` or stock is insufficient), the attempt MUST still record `approved`, MUST set `requiere_reembolso = true` with `incidencia_motivo` describing the failure, while the order state, history, and stock remain unchanged.

#### Scenario: Approved payment on cancelled order
- **GIVEN** an order cancelled while its payment was pending
- **WHEN** the webhook or creation result reports `approved`
- **THEN** the attempt records `approved` and the order remains `CANCELADO` with no stock change

### Requirement: Payment status query endpoint

`GET /api/v1/pagos/{pedido_id}` SHALL return the latest payment attempt for an order with `mp_status`, `mp_status_detail`, `monto`, and `updated_at`. It MUST allow the owning `CLIENT` and `PEDIDOS`/`ADMIN` roles, respond `403` for foreign clients and `STOCK`, `401` without authentication, and `404` for unknown orders or orders without attempts.

#### Scenario: Owner reads latest attempt
- **GIVEN** an order with two attempts where the latest is `rejected`
- **WHEN** the owning client calls `GET /api/v1/pagos/{pedido_id}`
- **THEN** the response shows the latest attempt's `rejected` status, amount, detail, and last update time

#### Scenario: Management roles can read payment status
- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests the payment status of any order
- **THEN** the system responds `200` with the latest attempt

#### Scenario: Foreign client and stock role denied
- **WHEN** a `CLIENT` requests payment status for another user's order or a `STOCK` user requests any order
- **THEN** the system responds `403` and exposes no payment data

#### Scenario: Order without attempts
- **WHEN** the caller requests payment status for an order that has no payment attempts
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Retry after rejected or cancelled payment

A client MAY retry a rejected or cancelled payment by calling `POST /api/v1/pagos/crear` again for the same `PENDIENTE` order. The retry MUST create a new attempt with a new idempotency key, keep the order unchanged, and preserve the previous attempt. While a `pending` or `in_process` attempt exists, or after approval, a new attempt MUST be rejected with `409`.

#### Scenario: Retry creates a new attempt
- **GIVEN** a `PENDIENTE` order whose latest attempt is `rejected`
- **WHEN** the client posts a new payment creation request
- **THEN** a new attempt is created with a different MercadoPago order and idempotency key, and the rejected attempt remains stored

#### Scenario: Active attempt blocks a new one
- **GIVEN** an order with a `pending` or `in_process` payment attempt
- **WHEN** the client requests another payment creation
- **THEN** the system responds `409` and no additional MercadoPago order is created

### Requirement: Payment page and dual online payment UI

The `/pagar/:pedidoId` route for `CLIENT` and `ADMIN` SHALL show the order amount and render:
- For a `PENDIENTE` `TARJETA` order without an active payment attempt: the MercadoPago CardPayment brick (`CardPaymentPanel`) with pre-submit validation and Spanish inline error feedback (plus a subtle Sandbox test-card hint when `VITE_MERCADOPAGO_SANDBOX` is enabled or, when unset, when using a `TEST-` public key).
- For a `PENDIENTE` `MERCADOPAGO` order: the `CheckoutProPanel` allowing the user to create a preference via `POST /api/v1/pagos/preferencia` and redirect to MercadoPago Checkout Pro (`sandbox_init_point` when `VITE_MERCADOPAGO_SANDBOX` is enabled or, when unset, when using a `TEST-` public key; `init_point` otherwise). Existing active attempts with `mp_status_detail === 'checkout_pro_pending'` MUST keep the panel accessible so the user can reopen Checkout Pro; other active attempts MUST redirect to `/pagar/:pedidoId/resultado`.
- Non-online (`EFECTIVO`, historical `TRANSFERENCIA`) and non-`PENDIENTE` orders MUST show explicit states without mounting any payment panel.

#### Scenario: Card payment submission
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order and a configured public key
- **WHEN** the client completes the CardPayment brick and submits
- **THEN** the payment request contains `pedido_id`, `card_token`, `payment_method_id`, optional `payment_type_id`, and installment fields only, and the app navigates to `/pagar/:pedidoId/resultado`

#### Scenario: Active payment attempt redirects to result
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order whose latest attempt is `pending` or `in_process`
- **WHEN** the client opens `/pagar/:pedidoId`
- **THEN** the page redirects to `/pagar/:pedidoId/resultado` without rendering the CardPayment brick

#### Scenario: Non-MercadoPago or closed order
- **WHEN** the client opens `/pagar/:pedidoId` for an `EFECTIVO`/`TRANSFERENCIA` order or a non-`PENDIENTE` order
- **THEN** the page explains that card payment is not available and renders no CardPayment brick

### Requirement: Payment result page with polling

The `/pagar/:pedidoId/resultado` route SHALL derive the displayed state from the canonical payment query. While the attempt is `pending` or `in_process`, it MUST poll the payment status and show a waiting message. Polling MUST tolerate transient network or server (`5xx`) errors without permanently halting while an active attempt is already loaded, MUST stop on terminal statuses (`approved`, `rejected`, `cancelled`), definitive errors (`401`/`403`/`404`), or after a maximum polling window (3 minutes) offering a manual `"Actualizar estado"` action to resume polling. When the attempt reaches a terminal status, the page MUST invalidate the order detail, orders list, product catalog, and admin metrics caches so the displayed order state stays synchronized. `approved` MUST show success with the updated order state, `rejected` MUST show the failure detail and a retry action, and `cancelled` MUST offer retry without creating a new order. Initial load errors MUST be shown.

#### Scenario: Success after approval
- **GIVEN** a payment attempt that becomes `approved`
- **WHEN** the result page reads the payment status
- **THEN** it shows a success message and the order's updated state

#### Scenario: Failure with retry
- **GIVEN** a payment attempt with status `rejected` and a status detail
- **WHEN** the result page renders
- **THEN** it shows the rejection reason and a retry action that returns to `/pagar/:pedidoId` without creating a new order

#### Scenario: Pending keeps polling
- **GIVEN** a payment attempt in `pending` or `in_process`
- **WHEN** the result page renders
- **THEN** it shows a waiting-for-confirmation message and continues polling until the status is terminal

#### Scenario: Polling stops on terminal status
- **WHEN** the payment status reaches `approved`, `rejected`, or `cancelled`
- **THEN** the result page stops polling
