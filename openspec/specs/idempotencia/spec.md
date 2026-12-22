# idempotencia Specification

## Purpose

Prevents duplicate charges and duplicate payment effects: every payment attempt uses a server-generated unique idempotency key, only one payment attempt may be active per order, and repeated or concurrent webhook deliveries produce exactly one confirmation and one stock decrement.

## Requirements

### Requirement: Server-generated unique idempotency key per attempt

Every payment attempt SHALL receive a server-generated UUID `idempotency_key` that is unique across attempts and MUST be sent to MercadoPago as the `x-idempotency-key` header when creating the order. Clients MUST NOT be able to supply or override `idempotency_key`; sending it in the request body MUST be rejected as an unknown field with `400`.

#### Scenario: Keys are unique per attempt
- **WHEN** two payment attempts are created for the same or different orders
- **THEN** each attempt stores a different UUID `idempotency_key`

#### Scenario: Client cannot choose the key
- **WHEN** a payment creation request includes an `idempotency_key` field
- **THEN** the system responds `400` with a field error and creates no attempt

#### Scenario: Key sent to MercadoPago
- **WHEN** the backend creates the MercadoPago order for an attempt
- **THEN** the outgoing request carries that attempt's `idempotency_key` as the idempotency header

### Requirement: One MercadoPago order per attempt

Each payment attempt SHALL map to a single MercadoPago order identifier, and that identifier MUST be unique when present. A single attempt MUST NOT create more than one MercadoPago order.

#### Scenario: Attempt maps to one order
- **GIVEN** a successful payment creation
- **THEN** the attempt stores exactly one MercadoPago order identifier and no other attempt uses it

### Requirement: At most one active payment attempt per order

A `PENDIENTE` order SHALL have at most one payment attempt in `pending` or `in_process`. The system MUST serialize concurrent creation requests for the same order using a row lock; the competing request MUST receive `409` and no additional MercadoPago order may be created. Attempts in `approved`, `rejected`, or `cancelled` do not count as active.

#### Scenario: Concurrent double submission creates one attempt
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order without active attempts
- **WHEN** two payment creation requests for the same order are processed concurrently
- **THEN** exactly one attempt and one MercadoPago order are created, and the other request responds `409`

#### Scenario: Active pending attempt blocks new payment
- **GIVEN** an order with a `pending` or `in_process` attempt
- **WHEN** the client calls payment creation again
- **THEN** the system responds `409` and the existing attempt is unchanged

### Requirement: Retry attempts are isolated and immutable history

Rejected or cancelled attempts MUST never be reused: a retry creates a new attempt with a new `idempotency_key` and new MercadoPago order. Notifications or results referring to an earlier attempt MUST update only that attempt and MUST NOT modify a newer attempt.

#### Scenario: New retry uses a new key
- **GIVEN** a `PENDIENTE` order with a `rejected` attempt
- **WHEN** the client retries payment
- **THEN** a new attempt is stored with a different `idempotency_key` and MercadoPago order while the rejected row is preserved unchanged

#### Scenario: Late notification for old attempt is isolated
- **GIVEN** a rejected attempt stored before a newer attempt
- **WHEN** a valid notification arrives for the old MercadoPago order
- **THEN** only the old attempt is updated and the newer attempt and order state are not altered by that old attempt

### Requirement: Duplicate webhook deliveries have no additional effect

Webhook processing MUST be idempotent: receiving the same notification or two notifications for the same payment status repeatedly or concurrently MUST NOT create another payment attempt, append duplicate history rows, decrement stock again, or transition an already confirmed order again. A duplicate MUST be acknowledged `200` without side effects.

#### Scenario: Duplicate approved webhook
- **GIVEN** an attempt whose `approved` notification was already processed and whose order is `CONFIRMADO`
- **WHEN** the same notification is delivered again
- **THEN** the system responds `200`, the order has one `PENDIENTE -> CONFIRMADO` history row, and stock was decremented only once

#### Scenario: Duplicate pending or rejected webhook
- **GIVEN** an attempt already stored as `rejected` or `pending`
- **WHEN** a notification with the same status is delivered again
- **THEN** the attempt is not duplicated, the response is `200`, and the order remains unchanged

#### Scenario: Concurrent duplicate deliveries confirm once
- **GIVEN** a `PENDIENTE` order and an approved notification delivered twice at the same time
- **WHEN** both webhook requests are processed
- **THEN** the order is confirmed once, stock is decremented once, and only one `SISTEMA` confirmation history row exists
