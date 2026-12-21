# Tasks

## 1. Cart store helpers and UI state

- [x] 1.1 In `frontend/src/shared/stores/cart-store.ts`, add `cartProductFromDetail(product: PublicProductDetail): CartProduct` (maps `id`, `nombre`, `precio_base → precio`, `imagen_url → imagenUrl`) and `subtotalCents(item)` / `lineSubtotal(item)` using the same integer-cents rule as `totalPrice` (have `totalPrice` reuse the cents helper); verify with unit tests in `cart-store.test.ts` covering the mapping and per-line subtotal (including 0.10 × 3 = 0.30).
- [x] 1.2 Extend `frontend/src/shared/stores/ui-store.ts` with non-persisted `cartDrawerOpen: boolean` and `openCartDrawer`/`closeCartDrawer` actions (keep `partialize` persisting only `theme`); verify with a UI store test that toggling the drawer does not appear in the persisted `food-store-ui` entry and that `reset-stores.ts` resets the drawer state.
- [x] 1.3 Add a shared `formatPrice` helper with fixed two decimals (`es-AR` / `ARS`) under `frontend/src/shared/lib/` and export it; verify with a unit test that values render with exactly two decimals (e.g. `0.3` → `$ 0,30`).

## 2. Cart feature components

- [x] 2.1 Create `frontend/src/features/cart/model/use-cart.ts` with slice selector hooks over `useCartStore` (`useCartItems`, `useCartItemCount` using `totalItems`, `useCartTotal` using `totalPrice`) and bound line action helpers that always pass the line's own `personalizacion` to `updateQuantity`/`removeItem`; verify with tests that two lines of the same product can be updated/removed independently.
- [x] 2.2 Create `frontend/src/features/cart/ui/AddToCartControl.tsx` (quantity integer ≥ 1 defaulting to 1, checkboxes only for ingredients with `es_removible`, add button disabled when `!disponible || !hay_stock`, calls `addItem` with `cartProductFromDetail` and exclusions-only personalization or `null`, confirmation toast) and export it from `features/cart/index.ts`; verify tests cover quantity validation, disabled unavailable/out-of-stock product, only removable ingredients offered, exclusions stored on the line, and repeat add merging quantities.
- [x] 2.3 Create `CartItemRow.tsx`, `CartSummary.tsx` and `ClearCartDialog.tsx` in `frontend/src/features/cart/ui/` (row shows name, unit price, quantity control with 0-removal, exclusions and line subtotal, remove button; summary shows total to two decimals, clear button opening the confirmation modal, and empty state with catalog link to `/`); verify tests cover rendered fields, quantity update/zero-removal, independent line removal, clear confirm/cancel, and empty state link.
- [x] 2.4 Create `CartDrawer.tsx` in `frontend/src/features/cart/ui/` reading `uiStore.cartDrawerOpen` with backdrop/Escape/close handling and rendering `CartSummary`; verify with tests that it opens/closes from the UI store and reflects live cart changes.

## 3. Shell, cart page and product detail integration

- [x] 3.1 Add a cart button to `frontend/src/widgets/app-shell/ui/AppShell.tsx` for authenticated `CLIENT`/`ADMIN` users showing the item count badge and calling `openCartDrawer`, and render `CartDrawer` in the shell; verify with AppShell tests covering badge count, drawer open/close, and visibility rules for other roles/anonymous users.
- [x] 3.2 Create `frontend/src/pages/carrito/` (`CarritoPage` rendering the heading and `CartSummary`) and wire `/carrito` in `frontend/src/app/router.tsx` so the existing nav item renders the page under its current role guard; verify with a page/router test that `/carrito` renders the summary and empty state for a client.
- [x] 3.3 Replace the disabled button in `frontend/src/pages/producto-detalle/ui/ProductoDetallePage.tsx` with `AddToCartControl` (shown for authenticated users with cart nav visibility; other users are not offered add-to-cart) and reuse the shared `formatPrice` helper; verify with updated `ProductoDetallePage` tests covering the add-to-cart flow and visibility gating.

## 4. Integration verification

- [x] 4.1 Run the full frontend test suite and build/typecheck (`npm test`, `npm run build`) and verify all tests pass with no regressions to existing catalog, shell, store, or auth behavior; confirm no backend files changed.
- [x] 4.2 Run `openspec validate 10-shopping-cart` and `openspec status --change "10-shopping-cart"` and verify every artifact is done and the validation passes.

## Workflow follow-up

- Review the proposal, spec, design and tasks before implementation.
- When ready, run `/opsx:apply 10-shopping-cart` in a fresh implementation turn.
- After implementation and verification, archive the change with `/opsx:archive 10-shopping-cart`.
