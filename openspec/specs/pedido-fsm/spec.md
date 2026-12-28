# pedido-fsm Specification

## Purpose

Controls the lifecycle of an order: validates state transitions against an explicit map, enforces actor roles and ownership, requires a motive to cancel, and applies the corresponding atomic stock changes.

## Requirements

### Requirement: Explicit transition map

The system SHALL allow only these order transitions: `PENDIENTE -> CONFIRMADO`, `PENDIENTE -> CANCELADO`, `CONFIRMADO -> EN_PREP`, `CONFIRMADO -> CANCELADO`, `EN_PREP -> EN_CAMINO`, `EN_PREP -> CANCELADO` and `EN_CAMINO -> ENTREGADO`. `ENTREGADO` and `CANCELADO` MUST be terminal with no outgoing transition.

#### Scenario: Sequential advance accepted
- **GIVEN** an order in `CONFIRMADO`
- **WHEN** an authorized `PEDIDOS` user requests `EN_PREP`
- **THEN** the order becomes `EN_PREP` and the response reports `estado_codigo = EN_PREP`

#### Scenario: Skipped or backward transition rejected
- **GIVEN** an order in `PENDIENTE`
- **WHEN** an authorized user requests `EN_PREP` or `EN_CAMINO`
- **THEN** the system responds `409` with the standard error envelope and the order state is unchanged

#### Scenario: Terminal state rejects changes
- **GIVEN** an order in `ENTREGADO` or `CANCELADO`
- **WHEN** any user requests any new state
- **THEN** the system responds `409` and no history record is added

### Requirement: State transition endpoint

The system SHALL expose `PATCH /api/v1/pedidos/{id}/estado` accepting `{ nuevo_estado, motivo? }`. A successful transition MUST respond `200` with the updated order including `id` and `estado_codigo`. Unknown fields, blank/invalid state codes or a missing order MUST be rejected.

#### Scenario: Successful transition response
- **GIVEN** an order in `EN_CAMINO`
- **WHEN** an authorized user sends `{ "nuevo_estado": "ENTREGADO" }`
- **THEN** the system responds `200` with the order `id` and `estado_codigo = ENTREGADO`

#### Scenario: Invalid payload rejected
- **WHEN** a client sends an unknown field, an unknown state code or an empty body to the transition endpoint
- **THEN** the system responds `400` with field errors and changes nothing

#### Scenario: Unknown order
- **WHEN** an authorized user calls the transition endpoint for an order id that does not exist
- **THEN** the system responds `404` with the standard error envelope

### Requirement: Transition endpoint authentication and roles

`PATCH /api/v1/pedidos/{id}/estado` SHALL require a valid Bearer token and MUST allow only `CLIENT`, `PEDIDOS` and `ADMIN` roles. Missing or invalid authentication MUST respond `401`; roles such as `STOCK` MUST respond `403`.

#### Scenario: Unauthenticated transition denied
- **WHEN** a request without a valid access token calls the transition endpoint
- **THEN** the system responds `401` and the order is unchanged

#### Scenario: Stock role denied
- **WHEN** an authenticated `STOCK` user calls the transition endpoint
- **THEN** the system responds `403` and the order is unchanged

#### Scenario: Admin parity on management transitions
- **WHEN** an authenticated `ADMIN` advances or cancels an order where the transition permits management roles
- **THEN** the request is authorized like `PEDIDOS` (US-065)

### Requirement: Per-transition role rules and cancellation from EN_PREP

Advanced transitions `CONFIRMADO -> EN_PREP`, `EN_PREP -> EN_CAMINO`, `EN_CAMINO -> ENTREGADO` and cancellation from `CONFIRMADO` SHALL require `PEDIDOS` or `ADMIN`. Cancellation from `EN_PREP` MUST be allowed only for `ADMIN` (RN-FS08, RN-RB08). A role without permission for the requested transition MUST receive `403`.

#### Scenario: PEDIDOS advances confirmed order to preparation
- **GIVEN** an order in `CONFIRMADO`
- **WHEN** an authenticated `PEDIDOS` user requests `EN_PREP`
- **THEN** the order moves to `EN_PREP`

#### Scenario: PEDIDOS cannot cancel in preparation
- **GIVEN** an order in `EN_PREP`
- **WHEN** an authenticated `PEDIDOS` user requests `CANCELADO` with a motive
- **THEN** the system responds `403` and the order remains `EN_PREP`

#### Scenario: Admin cancels in preparation
- **GIVEN** an order in `EN_PREP`
- **WHEN** an authenticated `ADMIN` user requests `CANCELADO` with a motive
- **THEN** the order moves to `CANCELADO`

### Requirement: Client ownership and pending cancellation

Cancellation from `PENDIENTE` SHALL be allowed for the owning `CLIENT`, `PEDIDOS` and `ADMIN`. A `CLIENT` MUST only operate on their own orders: requests against another user's order MUST respond `403` **before** evaluating transition validity or exposing the order's current state (preventing state-oracle IDOR), and a `CLIENT` MUST NOT perform any advance transition. Roles outside `{CLIENT, PEDIDOS, ADMIN}` MUST also receive `403` before evaluating transition validity.

#### Scenario: Client cancels own pending order
- **GIVEN** a `PENDIENTE` order owned by the authenticated `CLIENT`
- **WHEN** the client requests `CANCELADO` with a motive
- **THEN** the order becomes `CANCELADO`

#### Scenario: Client cannot touch another user's order
- **GIVEN** an order owned by another user
- **WHEN** an authenticated `CLIENT` requests a cancellation
- **THEN** the system responds `403` and the order is unchanged

#### Scenario: Client cannot advance an order
- **GIVEN** the client's own order in `CONFIRMADO`
- **WHEN** the client requests `EN_PREP`
- **THEN** the system responds `403` and the order is unchanged

### Requirement: Manual confirmation rules by payment method

The transition `PENDIENTE -> CONFIRMADO` for online payment orders (`MERCADOPAGO`, `TARJETA`) MUST NOT be executable through `PATCH /api/v1/pedidos/{id}/estado` or by any human actor (RN-FS02); any manual request for a `MERCADOPAGO` or `TARJETA` order MUST respond `409` with the order left in `PENDIENTE` and no new history record.

`EFECTIVO` orders are auto-confirmed atomically upon creation. For historical non-online orders remaining in `PENDIENTE` (such as legacy `EFECTIVO` or `TRANSFERENCIA` rows), `PEDIDOS` and `ADMIN` roles SHALL be allowed to confirm them via `PATCH /api/v1/pedidos/{id}/estado`, decrementing stock atomically within the same Unit of Work and recording the acting `usuario_id` in history. A `CLIENT` attempting to confirm any order MUST respond `403`.

#### Scenario: Manager attempts manual confirmation on online payment order
- **GIVEN** a `MERCADOPAGO` or `TARJETA` order in `PENDIENTE`
- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests `nuevo_estado = CONFIRMADO`
- **THEN** the system responds `409`, the order remains `PENDIENTE` and no history row is added

#### Scenario: Manager confirms cash or transfer order
- **GIVEN** an `EFECTIVO` or `TRANSFERENCIA` order in `PENDIENTE` with sufficient stock
- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests `nuevo_estado = CONFIRMADO`
- **THEN** the system responds `200`, the order becomes `CONFIRMADO`, stock is decremented atomically and the history row records `usuario_id = actor.id`

#### Scenario: Client attempts manual confirmation
- **GIVEN** an order in `PENDIENTE`
- **WHEN** an authenticated `CLIENT` user requests `nuevo_estado = CONFIRMADO`
- **THEN** the system responds `403`, the order remains `PENDIENTE` and no history row is added

#### Scenario: Foreign client cannot probe order state via invalid transition
- **GIVEN** an order owned by another user in any state (including terminal states)
- **WHEN** an authenticated `CLIENT` sends any transition request (even invalid or terminal)
- **THEN** the system responds `403` without revealing `estado_actual`

### Requirement: Cancellation motive required

Every request with `nuevo_estado = CANCELADO` MUST include a non-empty `motivo` after trimming whitespace (RN-FS05 motive rule). A missing or blank motive MUST respond `400` with a field error on `motivo` and MUST NOT change the order or its history.

#### Scenario: Cancellation without motive rejected
- **GIVEN** an order in `PENDIENTE`
- **WHEN** an authorized user requests `CANCELADO` without `motivo` or with only spaces
- **THEN** the system responds `400` referencing `motivo` and the order remains `PENDIENTE`

#### Scenario: Cancellation with motive accepted
- **GIVEN** an order in `PENDIENTE`
- **WHEN** an authorized user requests `CANCELADO` with a non-empty motive
- **THEN** the order becomes `CANCELADO` and the motive is stored in the new history record

### Requirement: Atomic stock decrement on confirmation

Confirming an order MUST decrement each product's stock by the aggregated ordered quantity across all order lines within the same Unit of Work as the state change (RN-FS03). The decrement MUST be conditional so stock can never become negative; if any product lacks sufficient stock, the whole transition MUST fail with `409` and leave the order and history unchanged (RN-FS04).

#### Scenario: Stock decremented on confirmation
- **GIVEN** a `PENDIENTE` order with product A quantity 2 and product B quantity 1
- **WHEN** the order transitions to `CONFIRMADO`
- **THEN** product A stock decreases by 2, product B stock decreases by 1, and the order is `CONFIRMADO`

#### Scenario: Duplicate lines aggregate stock decrement
- **GIVEN** a `PENDIENTE` order with two lines for the same product (quantity 2 and quantity 3)
- **WHEN** the order transitions to `CONFIRMADO`
- **THEN** that product's stock decreases by 5

#### Scenario: Insufficient stock rolls back confirmation
- **GIVEN** a `PENDIENTE` order whose product stock is now lower than the ordered quantity
- **WHEN** the order attempts to transition to `CONFIRMADO`
- **THEN** the system responds `409`, the order remains `PENDIENTE`, no history row is added and no product stock changes

### Requirement: Atomic stock restore on cancellation

Cancelling an order from `CONFIRMADO` or `EN_PREP` MUST restore each product's stock by the aggregated ordered quantity within the same Unit of Work as the state change (RN-FS05). Cancelling from `PENDIENTE` MUST NOT modify stock because it was never decremented.

#### Scenario: Cancel confirmed order restores stock
- **GIVEN** a `CONFIRMADO` order whose stock was decremented at confirmation
- **WHEN** an authorized user cancels it with a motive
- **THEN** the order becomes `CANCELADO` and each product's stock increases by its aggregated ordered quantity

#### Scenario: Cancel pending order leaves stock untouched
- **GIVEN** a `PENDIENTE` order and products with their current stock
- **WHEN** an authorized user cancels it with a motive
- **THEN** the order becomes `CANCELADO` and no product's stock changes

#### Scenario: Restore failure rolls back cancellation
- **GIVEN** a `CONFIRMADO` order whose stock restore fails inside the transaction
- **WHEN** the cancellation is processed
- **THEN** the transaction rolls back, the order remains `CONFIRMADO` and no history row is added

### Requirement: System confirmation path for payments

The domain service SHALL expose a transition entry point with a system actor (`SISTEMA`, no user id) that performs only `PENDIENTE -> CONFIRMADO`, applies the atomic stock decrement and records `usuario_id = NULL` in history. Any other transition or state through the system path MUST be rejected.

#### Scenario: System confirms pending order
- **GIVEN** a `PENDIENTE` order with enough stock
- **WHEN** the system actor advances it to `CONFIRMADO`
- **THEN** the order becomes `CONFIRMADO`, stock is decremented once and the new history row has `usuario_id = NULL`

#### Scenario: System path rejects non-confirmation
- **GIVEN** an order in `CONFIRMADO`
- **WHEN** the system actor requests `EN_PREP` or a system actor requests confirmation of an order not in `PENDIENTE`
- **THEN** the transition is rejected and nothing changes

### Requirement: Order management FSM controls UI

The `/gestion/pedidos` page for `PEDIDOS` and `ADMIN` SHALL let users load an order by id and see its state, valid advance actions and a cancel action, each confirmed in a dialog. Cancellation MUST require a non-empty motive; submission is disabled while blank or pending and API errors are shown inside the dialog.

#### Scenario: Advance action available per state
- **GIVEN** a loaded `CONFIRMADO` order and a `PEDIDOS` user on `/gestion/pedidos`
- **WHEN** the page renders the FSM controls
- **THEN** an advance action to `EN_PREP` is offered; for `PENDIENTE`, `"Confirmar pedido"` (`PENDIENTE -> CONFIRMADO`) is offered only for non-online payment methods (not `MERCADOPAGO` or `TARJETA`)

#### Scenario: Advance requires confirmation
- **GIVEN** a loaded `CONFIRMADO` order
- **WHEN** the user clicks the advance action and confirms in the dialog
- **THEN** no request is sent before confirmation and, after confirming, the order shows `EN_PREP`

#### Scenario: Cancel requires motive and confirmation
- **GIVEN** a loaded `PENDIENTE` order
- **WHEN** the user opens the cancel action, leaves the motive blank and tries to confirm
- **THEN** the dialog keeps the cancel submission disabled and no request is sent

#### Scenario: Successful cancellation updates view
- **GIVEN** a loaded `PENDIENTE` order
- **WHEN** the user opens cancel, enters a motive and confirms while the API succeeds
- **THEN** the page shows the order as `CANCELADO` and the timeline includes the cancellation motive

#### Scenario: Role-dependent cancel availability
- **GIVEN** a loaded `EN_PREP` order
- **WHEN** the page is used by `PEDIDOS` versus `ADMIN`
- **THEN** `PEDIDOS` is not offered the cancel action and `ADMIN` is offered it

### Requirement: Client pending order cancellation UI

The `/pedidos/:pedidoId` page SHALL allow the owning `CLIENT` (or owning `ADMIN`) to cancel their own `PENDIENTE` order via the shared cancellation dialog requiring a non-empty motive. The cancel action MUST NOT be offered for non-`PENDIENTE` orders or orders owned by another user.

#### Scenario: Owner cancels pending order from detail page
- **GIVEN** an authenticated `CLIENT` viewing their own `PENDIENTE` order on `/pedidos/:pedidoId`
- **WHEN** the user opens `"Cancelar pedido"`, enters a non-empty motive and confirms
- **THEN** the app sends `PATCH /api/v1/pedidos/{id}/estado` with `nuevo_estado = CANCELADO` and the motive, updating the order view on success

#### Scenario: Cancel action hidden for non-pending or foreign orders
- **GIVEN** an order in `CONFIRMADO` or higher, or owned by another user
- **WHEN** `/pedidos/:pedidoId` renders
- **THEN** no `"Cancelar pedido"` action is offered
