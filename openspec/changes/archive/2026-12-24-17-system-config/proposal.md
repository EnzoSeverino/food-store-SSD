# Proposal

## Why

Admins cannot adjust operational parameters (shipping cost, business hours, delivery zone, system message) without changing code and redeploying, and the shipping cost used by order creation and pre-checkout is still a hardcoded `50.00`. US-060 asks for an auditable, type-validated system configuration panel whose changes take effect immediately.

## What Changes

- Add the `configuracion` capability backed by a key-value table (`clave`, `valor`, `actualizado_por_id`, `actualizado_en`) and a typed catalog of operational keys: `costo_envio` (decimal, default `50.00`), `horario_atencion`, `zona_entrega` and `mensaje_sistema` (text, with defaults).
- Add `GET /api/v1/admin/configuracion` and `PUT /api/v1/admin/configuracion`, both `ADMIN`-only (`401` without a valid token, `403` for other roles). `GET` returns every catalog key with its value, type and last-update audit metadata; `PUT` accepts a non-empty list of `{ clave, valor }` rows, validates each value against its key type, rejects unknown or duplicate keys with `400` field errors, applies all changes atomically and records the acting admin and timestamp on each modified key.
- Apply configuration immediately without restarting: every read loads the current value from the database; order creation and pre-checkout validation use the configured `costo_envio` (falling back to `50.00` when no override exists) while already-created orders keep their stored `costo_envio` snapshot.
- Replace the `/admin/configuracion` placeholder with an admin configuration page: typed inputs (`decimal` / text), client-side validation by value type, save of changed keys only, audit information per key and loading/error states.
- Add the Alembic migration for `configuracion`, backend and frontend tests, and README documentation for the endpoints and route.
- **BREAKING** behavior change for `pedidos` and `pre-checkout`: the shipping cost is no longer a fixed `50.00` constant; it is read from system configuration. The default remains `50.00` so unconfigured deployments behave unchanged.

## Capabilities

### New Capabilities

- `configuracion`: key-value system configuration store, admin-only read/update API with typed validation and per-key audit metadata, immediate application to shipping cost calculation, and the admin configuration panel UI.

### Modified Capabilities

- `pedidos`: the "Order total and shipping cost" requirement now takes `costo_envio` from system configuration (default `50.00`) instead of a fixed value.
- `pre-checkout`: the "Pre-checkout validation endpoint" requirement now reports the configured `costo_envio` (default `50.00`) instead of a fixed value.

## Impact

- **Backend**: new `backend/app/modules/configuracion/` module (model, schemas/catalog, repository, service, router), registration in `UnitOfWork` (`app/core/uow.py`) and model import in `app/db/base.py`, a new Alembic revision after `f6a7b8c9d0e1` creating `configuracion`, and router mounting under `/api/v1` in `app/main.py`. `app/modules/pedidos/service.py` reads the configured shipping cost in order creation and pre-checkout validation. No new dependency.
- **APIs**: new `GET /api/v1/admin/configuracion` and `PUT /api/v1/admin/configuracion`; existing order and pre-checkout responses keep their shapes and default values.
- **Frontend**: new `shared/api/configuracion.ts` (re-exported from `shared/api/index.ts`), new `features/system-config` feature, new `pages/admin-configuracion` page, router branch replacing the `/admin/configuracion` placeholder, and README route/endpoint documentation.
- **Data**: one new `configuracion` table with a nullable FK to `usuarios` (`ON DELETE SET NULL`); existing tables and stored order snapshots are unchanged. Test cleanup lists are updated to isolate config rows.
- **Out of scope**: third-party feature flags, secrets (remain in `.env`), a full change history per key (only the latest modifier per key is audited), and consuming business hours, delivery zone or system message in other screens.
