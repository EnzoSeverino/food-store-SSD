# Proposal

## Why

Food Store needs the product catalog that customers browse and staff manage, backed by the category tree and ingredient catalog delivered in changes 06 and 07. This closes Epic 05 (US-015 to US-023) and the catalog-admin parity story US-064, giving the store a real catalog with stock and availability controls before cart and order flows depend on it.

## What Changes

- Add a `productos` backend module with persistent `Producto`, `ProductoCategoria` (`es_principal`) and `ProductoIngrediente` (`es_removible`) models, constraints (`precio_base` fixed-precision numeric, `stock_cantidad >= 0`), soft delete, and one Alembic migration.
- Expose public catalog endpoints: paginated product listing with category (including descendants), name search, price range, availability and allergen-exclusion filters, plus product detail with categories and ingredients (allergens highlighted) that never reveals exact stock quantity.
- Expose protected catalog-management endpoints (`STOCK` and `ADMIN`): create, update, soft delete, replace category and ingredient associations, toggle availability, and adjust stock atomically so the stored quantity can never go negative.
- Support `incluir_eliminados` on management reads so authorized staff can review logically deleted products while public reads never expose them.
- Replace the category-deletion placeholder with a real check that blocks deleting a category that still has active associated products, honoring the existing `categorias` spec.
- Add the frontend catalog experience: home catalog grid with skeletons, debounced search and filters, product detail with allergen badges, a `/gestion/productos` management page, and a `/gestion/stock` stock and availability panel, replacing their placeholders behind the existing role guards.

## Capabilities

### New Capabilities
- `catalogo-productos`: Product catalog data model and relations, public browsing/filtering/detail behavior, protected product CRUD, category and ingredient association management, and visibility rules for unavailable or deleted products.
- `stock`: Inventory and availability management for products, including atomic stock adjustments that preserve the non-negative invariant and the availability toggle.

### Modified Capabilities
- None.

## Impact

- Backend: new `backend/app/modules/productos/` module (model, schemas, repository, service, router), router registration in `backend/app/main.py`, UoW repository exposure, a real product-association query replacing the placeholder in `backend/app/modules/categorias/repository.py`, a new Alembic migration under `backend/alembic/versions/`, and backend tests for catalog and stock rules.
- Frontend: `frontend/src/shared/api/productos.ts` typed client, product feature hooks/error mapping, catalog and detail pages on public routes, product management and stock pages wired into `frontend/src/app/router.tsx`, and UI tests.
- APIs: new public `GET /api/v1/productos` and `GET /api/v1/productos/{id}`; new protected `/api/v1/productos` create/update/delete, association, availability and stock endpoints under `/api/v1`. No breaking changes to existing endpoints.
- Data model: new `productos`, `producto_categorias` and `producto_ingredientes` tables with FKs to `categorias` and `ingredientes`; no changes to existing tables.
- Out of scope: stock decrement/restore triggered by order state transitions, cart and checkout integration (later changes).
