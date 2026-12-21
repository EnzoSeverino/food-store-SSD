# Proposal

## Why

Food Store needs a managed ingredient catalog so staff can register product components and flag allergens before products are modeled and sold. This closes the ingredient/allergen gap identified for Epic 04 (US-011 to US-014) and prepares the catalog for later product-ingredient associations and allergen-aware filtering.

## What Changes

- Add an `ingredientes` backend module with a persistent `Ingrediente` model (`nombre`, `es_alergeno`, audit timestamps, soft delete) and Alembic migration.
- Expose `/api/v1/ingredientes` endpoints to list ingredients with pagination and `es_alergeno` filtering, create, update, and soft-delete ingredients.
- Enforce case-insensitive ingredient name uniqueness among active ingredients and reject invalid create/update payloads with the standard RFC 7807 validation envelope.
- Add an authenticated stock/admin management UI for ingredients with allergen badges, create/edit flows, delete confirmation, and list filtering.
- Keep soft-deleted ingredients out of default reads and unavailable for future product associations, while preserving records for existing historical associations.

## Capabilities

### New Capabilities
- `ingredientes`: Ingredient catalog management, allergen flagging, protected mutations, and soft-delete behavior that preserves historical references.

### Modified Capabilities
- None.

## Impact

- Backend: `backend/app/modules/ingredientes/` (model, schemas, repository, service, router), `backend/app/main.py` router registration, new Alembic migration under `backend/alembic/versions/`, backend tests for ingredient rules.
- Frontend: `frontend/src/shared/api/` ingredient client/types, `frontend/src/pages/` or feature/page wiring for ingredient management, router/navigation entries for stock/admin access, UI tests for management behavior.
- Data model: new `ingredientes` table with soft-delete/audit fields and case-insensitive uniqueness constraint/index for active names.
- APIs: new `/api/v1/ingredientes` REST endpoints; no breaking changes to existing endpoints.
