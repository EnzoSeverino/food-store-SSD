# Proposal

## Why

Clients need to manage delivery addresses in their profile so they can select a saved address when placing an order. This change delivers the address domain and "My addresses" experience required by checkout (`11-orders-creation`), which snapshots the selected address at order creation.

## What Changes

- Add the `DireccionEntrega` data model (address fields + `es_principal` flag) linked to `Usuario`, including the Alembic migration for the new table.
- Add authenticated address CRUD endpoints under `/api/v1/direcciones` (list own, create, update, delete) plus `PATCH /api/v1/direcciones/{id}/principal` to set the default address.
- Enforce strict ownership by the authenticated user's JWT identity (`userId`/subject): users can only operate on their own addresses; requests targeting another user's address resolve as not found (404) to avoid leaking existence.
- Enforce default-address invariants in a single transaction:
  - the first address created for a user is marked principal automatically;
  - setting a new principal unsets the previous principal for that same user;
  - deleting the principal address reassigns principal to another remaining address (deterministic: most recently created/updated remaining, or none if no addresses remain).
- Add the "Mis direcciones" frontend page (list, create/edit form, delete action, set-default action) reachable to authenticated users from the app shell/profile area, using typed API calls and TanStack Query/Form patterns consistent with existing features.
- Add backend and frontend automated tests covering ownership, default-address transitions, and validation.

## Capabilities

### New Capabilities
- `direcciones`: Delivery-address management for the authenticated client (own-address CRUD, default-address selection/switching, and ownership/404 enforcement) exposed via API and the "Mis direcciones" UI.

### Modified Capabilities
- None. (No existing spec-level requirement changes; route/menu exposure is an implementation of the new capability within the existing navigation/route-guards contracts.)

## Impact

- **Backend**: new `app.modules.direcciones` (model/router/schemas/service/repository as needed), registration in `app/main.py` and `app/db/base.py` (and UoW repository wiring if following existing pattern), new Alembic migration creating the `direcciones_entrega` (or equivalent) table with FK to `usuarios`.
- **Frontend**: new `features/addresses` (or `features/direcciones`) API/hooks/UI and a `pages/mis-direcciones` page; router entry under the authenticated area (`/perfil/direcciones` or `/mis-direcciones`, final path decided in design) and a discoverable navigation link from profile/shell.
- **APIs**: `GET/POST /api/v1/direcciones`, `PUT /api/v1/direcciones/{id}`, `DELETE /api/v1/direcciones/{id}`, `PATCH /api/v1/direcciones/{id}/principal` (all authenticated, owner-only).
- **Data/constraints**: address belongs to one user; at most one principal per user (enforced by service transaction; optional partial unique index considered in design); deleting a user cascades or restricts per FK decision in design (default: FK to `usuarios` with cascade consistent with ownership).
- **Dependencies/systems**: reuses existing auth (`get_current_user`), UoW, error/validation patterns, and frontend auth/query/form infrastructure. No new external dependencies expected.
