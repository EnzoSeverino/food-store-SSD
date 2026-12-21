# Tasks

## 1. Backend data model, migration, and persistence

- [x] 1.1 Add `Producto`, `ProductoCategoria` and `ProductoIngrediente` SQLModels in `backend/app/modules/productos/model.py` with the fields, composite keys, FKs, `CHECK` constraints and principal/removable flags from the design; verify imports succeed and constraints match `design.md` section 2.
- [x] 1.2 Create one Alembic migration after `b2c3d4e5f6a7` creating the three tables, constraints, partial unique principal index and lookup indexes; verify `alembic upgrade head`, `alembic downgrade -1`, and re-upgrade succeed on the test database.
- [x] 1.3 Expose `productos`, `producto_categorias` and `producto_ingredientes` repositories through `UnitOfWork` (or a `ProductoRepository` plus base repos) and implement catalog list/detail queries with visibility rules, recursive category CTE, escaped `ILIKE` search, price range, allergen exclusion and pagination totals; verify repository tests cover each filter and totals.
- [x] 1.4 Implement `ProductoRepository` association replacement helpers and atomic availability/stock operations (`UPDATE ... RETURNING` with non-negative guard); verify repository tests show decrement beyond zero returns no row and leaves stock unchanged.
- [x] 1.5 Replace the placeholder in `CategoriaRepository.has_active_associated_products` with a real active-product join; verify categorias tests cover deletion blocked by an active associated product and allowed when only soft-deleted products reference it.

## 2. Backend catalog and stock API

- [x] 2.1 Implement product schemas (create/update, association lists, availability, stock, public/management read models) with price `> 0` and at most two decimals, sanitized required strings, non-negative stock and `extra="forbid"`; verify schema tests cover invalid price, decimal places, unknown fields and negative values.
- [x] 2.2 Implement product service rules: create/update/soft delete, association validation and replacement (duplicates, active references, already-associated soft-deleted ingredients, single principal default) and stock/availability with 404/409/400 mapping; verify service or route tests cover each rule.
- [x] 2.3 Add `get_optional_current_user` in `backend/app/shared/dependencies.py` and implement the `/api/v1/productos` router with all list/detail/create/update/delete/association/availability/stock endpoints, role guards on mutations, and registration in `backend/app/main.py`; verify route tests cover public access and 401/403 responses.
- [x] 2.4 Add backend API tests for public listing/filters (including descendant category and allergen exclusion), public detail hiding `stock_cantidad`, management visibility with `incluir_eliminados`, product CRUD, association replacement, availability toggle and atomic stock adjustments; verify the new productos suite and existing categorias/ingredientes suites pass.
- [x] 2.5 Document the new product and catalog endpoints in `README.md`; verify each documented path and method matches the registered OpenAPI routes.

## 3. Frontend public catalog and detail

- [x] 3.1 Add `frontend/src/shared/api/productos.ts` with typed functions and response/query payload types for all product endpoints and re-export them from `shared/api/index.ts`; verify typecheck and client tests pass.
- [x] 3.2 Add `features/products` query/mutation hooks and error mapping following the existing ingredients feature (`queryKeys`, `keepPreviousData`, invalidation on mutations); verify hook tests and typecheck pass.
- [x] 3.3 Replace the home placeholder with the public catalog page: debounced name search, category and price/allergen filters, skeleton loading grid, pagination, empty/error states and product cards with availability; verify page tests cover filter changes, debounce and loading/empty states.
- [x] 3.4 Add the public product detail page with categories, ingredients, highlighted allergen badges and availability without exact stock, and wire route `/productos/:id` under the shell; verify route and page tests render detail data and the not-found state.

## 4. Frontend catalog and stock management

- [x] 4.1 Replace `/gestion/productos` placeholder with the management page: paginated list with search and `incluir_eliminados` toggle, create/edit modal with scalar fields and category/ingredient association editors (principal/removable flags), delete confirmation and error handling; wire in `router.tsx` and verify page tests cover CRUD flows.
- [x] 4.2 Replace `/gestion/stock` placeholder with the stock panel: product list with `stock_cantidad`, increment/absolute adjustment, availability toggle, and conflict/not-found handling; wire in `router.tsx` and verify page tests cover adjust success and negative-stock conflict.
- [x] 4.3 Update the README frontend routes table (home catalog, product detail, management and stock pages implemented) and verify the documented routes match `router.tsx` and navigation tests.

## 5. Integration verification

- [x] 5.1 Run backend pytest for productos, categorias, ingredientes and shared modules plus frontend `npm test` and `npm run typecheck`; verify all selected suites pass without regressions.
- [x] 5.2 Run `openspec validate "08-products-catalog-stock"` and `openspec status --change "08-products-catalog-stock"`; verify all artifacts are rated done and ready for review.

## Workflow follow-up

- After implementation and review, sync the `catalogo-productos` and `stock` delta specs into `openspec/specs/` and archive the change when requested.
