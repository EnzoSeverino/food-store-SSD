# Proposal

## Why

Clients browsing the catalog need a way to assemble an order before checkout: adding products with a quantity, customizing them by excluding ingredients, reviewing a summary with totals, and removing or clearing items. This change delivers the client-side shopping cart experience (US-029 to US-034) that `11-orders-creation` will consume as the checkout input, with no backend cart endpoint (RN-CR01).

## What Changes

- Complete the cart store contract in `shared/stores/cart-store.ts` so the UI can map catalog products (`imagen_url`, `precio_base`) into cart lines, and expose per-line subtotal calculation in cents consistent with `totalPrice`. Keep the existing persisted `food-store-cart` storage, line fusion, exclusion normalization and logout survival (RN-CR02..05) intact.
- Add an add-to-cart action on the product detail page with quantity selector, disabled unless the product is available and in stock, and an ingredient-exclusion editor limited to the ingredients the product actually has (and that are marked removable).
- Add a global cart drawer opened from the app shell header, showing the cart summary (product name, quantity, unit price, exclusions, line subtotal, grand total at 2 decimals), quantity controls, remove action, "vaciar carrito" with confirmation dialog, and empty state with a link back to the catalog.
- Add the `/carrito` page (`Mi Carrito` nav item) rendering the same summary for the client role, with an empty state and catalog link.
- Add frontend automated tests covering add/merge/exclusion, quantity update including zero-removal, remove, clear-with-confirmation, persistence across reload/logout, exclusion restriction to the product's removable ingredients, summary rendering with 2-decimal prices, and empty state.

## Capabilities

### New Capabilities
- `carrito`: Shopping cart behavior for the client — adding products with quantity, ingredient-exclusion customization restricted to the product's own ingredients, quantity updates/removal/clear with confirmation, derived totals, persistence across reload/browser close/logout, and the drawer/page summary UI.

### Modified Capabilities
- None. (The existing `client-state` spec already covers cart persistence, line identity/totals and store operations from `02-setup-frontend-foundation`; this change builds the product-facing cart behavior and UI on top without changing those requirements.)

## Impact

- **Backend**: none. No cart model, table, migration or endpoint (RN-CR01).
- **Frontend**: `shared/stores/cart-store.ts` (small additions such as line subtotal helper and catalog-to-cart product mapping), new `features/cart` (UI components: drawer, summary, item row, exclusion editor, add-to-cart control, clear-confirmation modal; hooks/selectors), `pages/carrito` page, app shell header cart button with item-count badge, router entry for `/carrito`, and updates to `pages/producto-detalle` to replace the disabled "próximamente" button.
- **APIs/dependencies**: consumes existing public product detail (`GET /api/v1/productos/{id}`) with its ingredient flags; reuses `shared/ui` components (`Modal`/`Button`/`Input`), the app shell and `uiStore` for toasts. No new external dependencies.
