# Spec Delta

## ADDED Requirements

### Requirement: Order detail includes latest payment summary

`GET /api/v1/pedidos/{id}` SHALL include a `pago` field containing the latest payment attempt (`id`, `mp_status`, `mp_status_detail`, `monto`, `updated_at`) or `null` when the order has no payment attempts. The existing detail fields and authorization rules MUST remain unchanged.

#### Scenario: Detail includes latest attempt
- **GIVEN** an order with an older rejected attempt and a newer approved attempt
- **WHEN** an authorized user requests the order detail
- **THEN** `pago` returns the newer attempt's status, amount, and last update

#### Scenario: Detail without attempts
- **GIVEN** an order with no payment attempts
- **WHEN** an authorized user requests the order detail
- **THEN** `pago` is `null` and all existing detail fields remain present

### Requirement: Order detail payment block UI

The client and management order detail views SHALL show the latest payment status, amount, and last update when `pago` exists, and SHALL offer a pay action linking to `/pagar/:pedidoId` for `PENDIENTE` `MERCADOPAGO` orders. After a rejected or cancelled attempt the action MUST read as a retry; after approval the page MUST show the approved state; non-MercadoPago orders MUST NOT show a card payment action.

#### Scenario: Pending order with rejected attempt offers retry
- **GIVEN** a `PENDIENTE` `MERCADOPAGO` order whose latest attempt is `rejected`
- **WHEN** the client opens `/pedidos/:pedidoId`
- **THEN** the payment block shows the rejection status and a retry action that navigates to `/pagar/:pedidoId`

#### Scenario: Approved payment shown on detail
- **GIVEN** an order with an approved payment
- **WHEN** an authorized user opens its detail
- **THEN** the payment block shows the approved status, amount, and last update

#### Scenario: Non-MercadoPago order has no card action
- **GIVEN** a `PENDIENTE` order whose payment method is `EFECTIVO` or `TRANSFERENCIA`
- **WHEN** the user opens its detail
- **THEN** no card pay or retry action is shown
