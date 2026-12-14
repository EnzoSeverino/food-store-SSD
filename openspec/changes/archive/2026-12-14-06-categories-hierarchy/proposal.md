# Proposal

## Why

The catalog needs a first-class category system so staff can organize products and clients can browse a hierarchical catalog. This change delivers the `06-categories-hierarchy` slice (US-007..US-010): a public category tree and a protected management flow, built on the existing persistence, auth/RBAC, and app-shell foundations.

## What Changes

- Add a `categorias` backend module (model, schemas, repository/service logic, router) for category CRUD with self-referential `padre_id` and soft delete.
- Expose `GET /api/v1/categorias` as a public endpoint that returns the full nested category tree resolved with a PostgreSQL recursive CTE.
- Expose protected management endpoints for creating, updating, and deleting categories, restricted to `STOCK` and `ADMIN` roles.
- Enforce category integrity rules: reject self-parenting/cycles, reject duplicate names within the same level, and block deletion when active associated products exist or when child categories are not reassigned/removed.
- Add the `/gestion/categorias` management UI for `STOCK`/`ADMIN` (category tree view + create/edit/delete flows) and a reusable hierarchical category selector for later catalog features.
- Register the category model/repository in the persistence wiring (UoW/model exports) and mount the router under `/api/v1`.

## Capabilities

### New Capabilities
- `categorias`: Hierarchical product categories (self-referential parent, public nested tree, protected CRUD, soft delete, and integrity validations).

### Modified Capabilities
- None.

## Impact

- **Backend**: `backend/app/modules/categorias/` (new), `backend/app/main.py` (router mount), `backend/app/core/uow.py` and model exports (repository/model wiring), new Alembic migration for the `categorias` table/constraints/indexes.
- **API**: new `/api/v1/categorias` endpoints following existing RFC 7807 error/validation and RBAC patterns (`GET` public; mutating routes require `STOCK`/`ADMIN`).
- **Frontend**: `frontend/src/app/router.tsx` and/or a new categories management page replacing the current placeholder for `/gestion/categorias`; shared UI piece for a reusable hierarchical category selector (consumed by future product catalog work).
- **Data/behavior**: category rows are soft-deleted (`deleted_at`) and excluded from default reads/tree; deletion is blocked when active products are associated (association exists in change `08`) or active child categories remain.
- **Dependencies/systems**: PostgreSQL recursive CTE for tree reads; no new external libraries expected.

**Assumptions (minor, to confirm during design/spec):** duplicate-name validation is scoped to siblings (same `padre_id`, including root level) per US-007; "active associated products" will be enforced via the future product-category relation (change `08`) and is specified as a guard now so the contract is explicit.
