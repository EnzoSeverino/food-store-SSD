## Verification Report: 06-categories-hierarchy

**Date**: 2026-12-14
**Change**: `06-categories-hierarchy` (spec-driven)
**Tasks**: 13/13 complete

### Test Results

- `cd backend; .\.venv\Scripts\python.exe -m pytest tests/modules/categorias -q` -> **15 passed** (8.58s-15.09s across runs; final run 13.63s)
- `cd frontend; npm run test` -> **46 test files passed, 284 tests passed** (36.45s)
- `cd frontend; npx vitest run src/app/router.test.tsx` -> **1 file passed, 25 tests passed** (confirms `/gestion/categorias` remains behind auth guard and role routing intact)
- `cd frontend; npm run build` (`tsc --noEmit && vite build`) -> **build passed** (Vite chunk-size warning only; no type/build errors)

No test failures observed.

### Spec Compliance

| Requirement | Status | Notes |
|-------------|--------|-------|
| Public category tree (`GET /api/v1/categorias`, nested, public) | PASS | `router.py` exposes unauthenticated `GET /categorias`; `service.list_category_tree()` assembles nested nodes (`id`, `nombre`, `padre_id`, `subcategories`) from repository rows. |
| Soft-deleted categories hidden from tree/default reads | PASS | Repo CTE filters `deleted_at IS NULL` for roots and recursive children; `get_by_id`/base repo default excludes deleted; route/service tests cover deleted-node exclusion. |
| Category creation (STOCK/ADMIN, required name, optional parent) | PASS | `POST /categorias` protected by `require_role(["STOCK","ADMIN"])`; service normalizes/validates name and validates parent; root/subcategory flows covered by service + route tests. |
| Duplicate name rejected at same level (including roots) | PASS | Service precheck (`get_active_sibling_name_conflict`, case-insensitive, same `padre_id`/root) + DB partial unique index on active rows (`lower(nombre), coalesce(padre_id,0)`); tests cover root/sibling duplicates. |
| Missing/invalid parent rejected on create | PASS | Service raises `NotFoundError` for missing/deleted parent; test covers missing parent. |
| Category update (name/parent) by STOCK/ADMIN | PASS | `PUT /categorias/{id}` protected; service updates after validation; hierarchy update path exercised (cycle/self-parent tests confirm unchanged hierarchy on reject). |
| Self-parent rejected | PASS | Explicit service guard returns validation error on `padre_id == categoria_id`; test passes. |
| Cycle rejected on move | PASS | `CategoriaRepository.is_descendant` CTE detects ancestor/descendant moves; service rejects with validation error; test passes. |
| Duplicate name after update rejected | PASS | Uniqueness check excludes current category id; service + route-level duplicate/conflict behavior covered (service test asserts unchanged row). |
| Category deletion safeguards (soft delete, block active products/children) | PASS | Service blocks active children and active associated products (`ConflictError`), then soft-deletes; repo `soft_delete` sets `deleted_at`; tests cover child block, product-association block (seam mocked), and successful soft-mark/removal from active reads. |
| Category management authorization (401/403/public GET) | PASS | Mutations depend on `require_role`; unauthenticated -> 401, insufficient role -> 403, STOCK/ADMIN allowed; public GET remains open. API tests cover 401/403/public GET. |
| RFC 7807 error mapping for domain/validation/auth errors | PASS | Routes raise/propagate `InputValidationError`/`NotFoundError`/`ConflictError`; global handlers return `application/problem+json` envelope. API tests assert problem+json and statuses for 400/401/403/409. |

### Design Coherence

- **Self-referential model + soft delete + constraints**: FOLLOWED. `Categoria` has `id`, `nombre`, nullable self-FK `padre_id` (`RESTRICT`), timestamps, `deleted_at`, and `id <> padre_id` CHECK (`model.py`, migration).
- **Same-level uniqueness including roots**: FOLLOWED. Migration creates partial unique index on `lower(nombre), coalesce(padre_id, 0)` for active rows; service also prechecks.
- **Tree read via PostgreSQL recursive CTE + Python assembly**: FOLLOWED. `CategoriaRepository.list_tree_rows()` uses `WITH RECURSIVE`; service `_build_tree()` builds nested `subcategories`.
- **Integrity in service, DB as final guard**: FOLLOWED. Service validates name/parent/self/cycle/duplicates; DB has FK/CHECK/unique index; IntegrityError mapped to conflict fallback.
- **Delete guard with product-association seam for change 08**: FOLLOWED (intentional seam). `has_active_associated_products()` is isolated in repository and currently returns `False` with docstring noting change 08 will wire the real pivot query; service already enforces the guard.
- **API shape / authorization**: FOLLOWED. `/api/v1/categorias` mounted in `main.py`; GET public; POST/PUT/DELETE require `STOCK`/`ADMIN`; writes via `UnitOfWork` context.
- **Frontend management page + reusable selector**: FOLLOWED. `/gestion/categorias` renders `CategoriasPage` (tree + create/edit/delete flows) inside existing role-guarded route groups; `CategorySelect` provides reusable indented tree selector.
- **Migration plan/reversibility**: FOLLOWED. Revision `a1b2c3d4e5f6` creates/drops `categorias` + indexes; upgrade/downgrade/re-upgrade verified during implementation.

### Summary

- **CRITICAL**: None.
- **WARNING**: `CategoriaRepository.has_active_associated_products()` is a placeholder (`False`) by design until change `08` introduces the product-category pivot. The contract/guard path is in place and tested via monkeypatch, but real product-association blocking depends on change `08` wiring the query.
- **SUGGESTION**: Add a router-level happy-path API test for `PUT /categorias/{id}` (name/parent update) and a frontend router/render assertion that `/gestion/categorias` resolves to the management page (guard coverage exists, but not an explicit content assertion for this route).

**Verdict**: READY FOR ARCHIVE
