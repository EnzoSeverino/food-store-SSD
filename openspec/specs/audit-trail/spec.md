# audit-trail Specification

## Purpose

Provides an append-only audit trail of order state changes, exposed chronologically so clients, order managers and admins can trace who moved an order, when and why.

## Requirements

### Requirement: Append-only history record per transition

Every successful order transition MUST insert exactly one `HistorialEstadoPedido` row containing the order id, `estado_desde`, `estado_nuevo`, `usuario_id` (nullable for `SISTEMA`), optional `motivo` and `created_at`. The history MUST be append-only: no API path may update or delete existing rows, and failed transitions MUST insert nothing (RN-FS07, RN-DA05).

#### Scenario: Successful transition appends one record
- **GIVEN** an order in `CONFIRMADO` with its initial history row
- **WHEN** an authorized user advances it to `EN_PREP`
- **THEN** exactly one new history row exists with `estado_desde = CONFIRMADO`, `estado_nuevo = EN_PREP`, the actor's `usuario_id` and the transition timestamp

#### Scenario: Failed transition writes no history
- **GIVEN** an order in `PENDIENTE`
- **WHEN** a transition request is rejected for an invalid transition, a role denial or insufficient stock
- **THEN** the number of history rows for the order does not change

### Requirement: Actor identification including SISTEMA

Each history record MUST expose its actor as `SISTEMA` when `usuario_id` is null (automatic confirmation by payments) and as the acting user when a human performed the transition. User-attributed records MUST preserve the acting user's id and display name after the transition.

#### Scenario: Human actor recorded
- **GIVEN** an order in `CONFIRMADO`
- **WHEN** an authenticated user advances or cancels it
- **THEN** the new history row records that user's `usuario_id` and the history response identifies the actor as that user

#### Scenario: System actor recorded
- **GIVEN** a `PENDIENTE` order
- **WHEN** the payment system path confirms it
- **THEN** the new history row has `usuario_id = NULL` and the history response identifies the actor as `SISTEMA`

### Requirement: Chronological history endpoint

The system SHALL expose `GET /api/v1/pedidos/{id}/historial` returning the order's history ordered chronologically by `created_at` ascending (id as tie-breaker). Each entry MUST include `id`, `pedido_id`, `estado_desde`, `estado_nuevo`, `usuario_id`, `actor`, `motivo` and `created_at`, with the initial creation record having `estado_desde = NULL`.

#### Scenario: History is chronological
- **GIVEN** an order confirmed and then moved to `EN_PREP`
- **WHEN** an authorized user requests its history
- **THEN** the response lists the initial `PENDIENTE` row first, then `PENDIENTE -> CONFIRMADO`, then `CONFIRMADO -> EN_PREP`

#### Scenario: Cancellation motif present in history
- **GIVEN** an order cancelled with motive "Cliente desistió"
- **WHEN** an authorized user requests its history
- **THEN** the cancellation record includes `estado_desde`, `estado_nuevo = CANCELADO` and `motivo = "Cliente desistió"`

#### Scenario: Unknown order history
- **WHEN** an authorized user requests history for an order id that does not exist
- **THEN** the system responds `404` with the standard error envelope

### Requirement: History endpoint authorization

`GET /api/v1/pedidos/{id}/historial` SHALL require a valid Bearer token. `PEDIDOS` and `ADMIN` MUST be able to read any order's history; a `CLIENT` MUST only read their own order's history (otherwise `403`); other roles such as `STOCK` MUST receive `403`.

#### Scenario: Unauthenticated history denied
- **WHEN** a request without a valid access token calls the history endpoint
- **THEN** the system responds `401`

#### Scenario: Owner client reads history
- **GIVEN** an order owned by the authenticated `CLIENT`
- **WHEN** the client requests its history
- **THEN** the system responds `200` with the chronological entries

#### Scenario: Client cannot read another order's history
- **GIVEN** an order owned by another user
- **WHEN** an authenticated `CLIENT` requests its history
- **THEN** the system responds `403`

#### Scenario: Order manager and admin read any history
- **WHEN** an authenticated `PEDIDOS` or `ADMIN` user requests the history of any existing order
- **THEN** the system responds `200` with the chronological entries

#### Scenario: Stock role denied history
- **WHEN** an authenticated `STOCK` user calls the history endpoint
- **THEN** the system responds `403`

### Requirement: State timeline UI

The order management page SHALL render a chronological state timeline from the history endpoint, showing for each record the previous and new state, timestamp, actor (`SISTEMA` or user) and motive when present. The timeline MUST show loading and error states and refresh after a successful transition.

#### Scenario: Timeline displays transitions
- **GIVEN** an order with an initial `PENDIENTE` record and a `PENDIENTE -> CONFIRMADO` record
- **WHEN** a `PEDIDOS` user loads the order on `/gestion/pedidos`
- **THEN** the timeline shows both entries in chronological order with their timestamps and actors

#### Scenario: Timeline shows cancellation motive
- **GIVEN** an order cancelled with a motive
- **WHEN** the timeline renders
- **THEN** the cancellation entry shows the motive text

#### Scenario: Timeline refreshes after action
- **GIVEN** a loaded order timeline in `CONFIRMADO`
- **WHEN** the user advances the order to `EN_PREP`
- **THEN** the timeline shows the new `CONFIRMADO -> EN_PREP` entry without a manual page reload

#### Scenario: Timeline error state
- **GIVEN** the history request fails
- **WHEN** a user loads the order
- **THEN** the page shows an error message instead of an empty timeline
