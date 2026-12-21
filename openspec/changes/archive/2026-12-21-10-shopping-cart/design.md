# Design

## Context

See `proposal.md` (Why/What) and `openspec/changes/10-shopping-cart/specs/carrito/spec.md` for the observable requirements. Current state relevant to this change:

- `frontend/src/shared/stores/cart-store.ts` already implements the persisted cart from `02-setup-frontend-foundation`: `useCartStore` (Zustand `persist`, key `food-store-cart`), `CartProduct { id, nombre, precio, imagenUrl? }`, `CartItem { productoId, producto, cantidad, personalizacion: { exclusiones: number[]; nota?: string } | null }`, `addItem`, `removeItem`, `updateQuantity`, `clearCart`, `totalItems`, `totalPrice` (integer cents, `cents / 100`), `getItem`, plus `cartLineKey`/`normalizeCustomization`. `client-state` spec already fixes storage, line identity and totals. Tests live in `cart-store.test.ts`.
- `frontend/src/shared/stores/ui-store.ts` holds non-persisted UI state (`sidebarOpen`, `toasts`); only `theme` is persisted.
- `frontend/src/shared/config/navigation.ts` already lists `Mi Carrito` (`/carrito`) for `CLIENT` and `ADMIN`; `app/router.tsx` currently renders every nav item without a dedicated page through `PlaceholderPage`.
- `frontend/src/pages/producto-detalle/ui/ProductoDetallePage.tsx` renders the public product detail (`useProduct`) with a disabled "Agregar al carrito (próximamente)" button. `PublicProductDetail` exposes `disponible`, `hay_stock`, `precio_base`, `imagen_url` and `ingredientes: { id, nombre, es_alergeno, es_removible }[]`.
- `shared/ui` provides `Button`, `Input`, `Modal`, `Skeleton`, `Toast`; pages and widgets are wired through `app/router.tsx` and `widgets/app-shell/ui/AppShell.tsx` (header with `UserMenu` and the mobile menu button). `App.tsx` composes the shell with `authStore`.
- No backend cart endpoint, model or migration exists or is needed (RN-CR01).

Constraints: follow the existing Feature-Sliced layout (`shared` → `features` → `pages` → `widgets`/`app`), keep the `client-state` contract intact, no new dependencies, and no backend changes.

## Goals / Non-Goals

**Goals:**
- Deliver the client-facing cart experience (US-029..034) on top of the existing store: add with quantity, exclusion editor restricted to the product's removable ingredients, quantity update, remove, clear-with-confirmation, summary with 2-decimal totals and empty state.
- Make the cart reachable from the authenticated app shell (button + item count + drawer) and from the existing `/carrito` nav route (page), reflecting the same store state live.
- Cover the behavior with frontend tests.

**Non-Goals:**
- Stock and price validation at checkout or price-drift resolution (`11-orders-creation`).
- Exposing a free-text note editor in the UI (the store keeps `nota` support for `11` and existing tests).
- Changing the persistence format, storage key, fusion rules or totals math fixed by `client-state`.
- Adding a guest/anonymous cart checkout flow; checkout starts in `11`.

## Decisions

### 1. Keep `cartStore` as the single source of truth; add pure helpers, not new state
- **Decision**: Leave `CartState` fields and actions unchanged. Add exported helpers in `cart-store.ts`: `cartProductFromDetail(product: PublicProductDetail): CartProduct` (maps `id`, `nombre`, `precio_base → precio`, `imagen_url → imagenUrl`) and `subtotalCents(item: CartItem)` / `lineSubtotal(item: CartItem)` using the same `Math.round(precio * 100) * cantidad` rule as `totalPrice`, with `totalPrice()` delegating to the same cents reduction. UI reads the store through feature hooks (`useCartItems`, `useCartItemCount` via `totalItems()`, `useCartTotal` via `totalPrice()`) so components subscribe to slices/derived values.
- **Rationale**: The store is already spec'd and tested in `client-state`; adding parallel cart state or moving totals into components risks divergence from the persisted contract. Keeping `totalPrice` and line subtotal on one cents helper guarantees the 0.10 × 3 = 0.30 guarantee per line too.
- **Alternatives**: (a) Store prices as integer cents in `CartItem` — cleaner numerically but changes the persisted schema and `client-state` contract; rejected for this change (could be a future migration). (b) Compute subtotals in the summary component only — rejected because `11` checkout will reuse the same math.

### 2. Line targeting pitfall: always pass the line's own `personalizacion`
- **Decision**: When calling `updateQuantity`/`removeItem` from a cart row, pass `item.personalizacion` explicitly (even when `null`). The UI never calls `removeItem(productoId)` without the customization, because `removeItem(productoId, undefined)` removes every line of that product while `null` targets only the un-customized line.
- **Rationale**: The store supports multiple lines per product differing by exclusions/note; the two-argument overload with `undefined` is a footgun for row-level actions. A helper that binds `(productoId, personalizacion)` from the rendered `CartItem` prevents accidental cross-line deletion.
- **Alternatives**: Change `removeItem` signature to always require the customization — breaking change to tested store API used by `client-state`; rejected here.

### 3. Exclusion editor limited by product data, enforced at the UI boundary
- **Decision**: The add-to-cart control offers checkboxes only for `product.ingredientes.filter((ing) => ing.es_removible)`. On add it calls `addItem(productCart, cantidad, exclusiones.length > 0 ? { exclusiones } : null)`. No note input is rendered. The store remains agnostic of product ingredients (it is offline/local and has no catalog access).
- **Rationale**: Matches RN-CR04/RN-CR05 and the `ProductoIngrediente.es_removible` flag semantics ("habilita la personalización del pedido"). Filtering at render plus constructing the payload only from the offered list guarantees no foreign ingredient ID can enter the line from the UI. If a product has no removable ingredients, the control shows a hint and adds without customization.
- **Alternatives**: (a) Validate exclusion IDs against a cached catalog inside the store — couples a persisted client store to product data and adds stale-data complexity; rejected. (b) Offer all associated ingredients ignoring `es_removible` — contradicts the catalog contract; rejected.

### 4. Cart UI lives in `features/cart`, with drawer state in `uiStore`
- **Decision**: New `frontend/src/features/cart/`:
  - `model/use-cart.ts` — selector hooks (`useCartItems`, `useCartItemCount`, `useCartTotal`) and action binders over `useCartStore`.
  - `model/format-price.ts` (or `shared/lib`) — `formatPrice(value)` with `Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 })`, shared by cart UI and the product detail page.
  - `ui/AddToCartControl.tsx` — quantity stepper/input (integer ≥ 1, defaults to 1), removable-ingredient checkboxes, "Agregar al carrito" button; disabled when `!product.disponible || !product.hay_stock`; shows a confirmation toast (via `uiStore.pushToast`) on add. Rendered only for authenticated users whose roles include the cart nav visibility (`CLIENT`/`ADMIN`); other users see nothing / a link to log in (keeps `/carrito` and drawer consistent with nav access).
  - `ui/CartItemRow.tsx` — name, unit price, quantity control (decrement disabled at 1, increment, numeric input; changing to 0 removes the line), exclusions label(s), line subtotal, remove button.
  - `ui/CartSummary.tsx` — rows, grand total, "Vaciar carrito" (opens confirmation), empty state with `Link` to `/`.
  - `ui/ClearCartDialog.tsx` — `shared/ui` `Modal` with cancel/confirm; confirm calls `clearCart()`.
  - `ui/CartDrawer.tsx` — fixed right-side panel with backdrop, Escape/close handling and `CartSummary`; visibility from `uiStore.cartDrawerOpen` so both the shell button and the product page can open it.
  - `index.ts` — public exports.
  - Extend `uiStore` with non-persisted `cartDrawerOpen: boolean`, `openCartDrawer`, `closeCartDrawer`; keep `partialize` persisting only `theme`, and reset it in `test/reset-stores.ts` (already resets stores via initial state).
- **Rationale**: Matches the existing `features/*` pattern (model + ui + index) and reuses `Modal`/`Button`/`uiStore`. A single `CartSummary` rendered in both drawer and page avoids duplicated display logic and keeps the spec's "changes reflected without reload" property automatic (same store subscriptions).
- **Alternatives**: (a) Drawer-only without a page — nav already points to `/carrito` and US-033 treats the cart as an accessible view; rejected. (b) Page-only — the roadmap and US ask for a drawer accessible while browsing; rejected. (c) Separate drawer store — unnecessary; `uiStore` is the established ephemeral UI state holder.

### 5. Routes, shell control and product detail integration
- **Decision**: Add `pages/carrito/` (`CarritoPage` rendering `CartSummary` inside a simple layout with heading) and branch on `item.path === '/carrito'` in `router.tsx`'s `routeElement`, keeping it under the existing `RequireRole` group for `CLIENT`/`ADMIN`. Add a `CartButton` in `AppShell`'s header (shown for `CLIENT`/`ADMIN` authenticated users) displaying `totalItems()` as a badge and calling `openCartDrawer`; render `<CartDrawer />` alongside the shell. Replace the disabled button in `ProductoDetallePage` with `AddToCartControl`. Catalog cards keep "Ver detalle" only; add-to-cart starts from the detail page where ingredients are available for customization.
- **Rationale**: Reuses the single navigation source of truth and existing guards; no new route permissions. Starting from the detail page is required to present the product's ingredients for exclusions and matches the existing detail layout.
- **Alternatives**: (a) Quick-add on catalog cards — adds a second customization path and needs product detail fetch per card; deferred. (b) New cart route outside nav roles — inconsistent with nav visibility; rejected.

### 6. Clear confirmation and quantity edge cases
- **Decision**: "Vaciar carrito" opens `ClearCartDialog`; only the confirm button calls `clearCart()`. Quantity input accepts positive integers; an empty/0/negative/NaN commit removes the line (`updateQuantity` already deletes at `<= 0`), while non-numeric input is ignored/reset to current value. `addItem` guard (`<= 0` ignored, `Math.trunc`) remains the last line of defense. The decrement button stops at 1 (use remove or 0 to delete).
- **Rationale**: Satisfies US-034 confirmation and keeps invalid quantities from corrupting the store.
- **Alternatives**: Remove-only via trash icon and no 0 entry — US-031 explicitly requires 0 to remove; keep both.

### 7. Testing approach
- **Decision**: Extend `frontend/src/shared/stores/cart-store.test.ts` with sub-cent subtotal tests and `cartProductFromDetail` mapping. Add Vitest + Testing Library tests colocated with the feature components: `AddToCartControl` (disabled states, quantity ≥ 1, only removable ingredients offered, exclusions persisted on the line via store, merge on repeat add), `CartSummary` (all fields, 2-decimal totals, exclusions, quantity update/0-removal, remove line, clear confirm/cancel, empty state link), `CartDrawer`/`AppShell` (badge count, open/close, no cross-render issues), `CarritoPage`, and an updated `ProductoDetallePage` test. Reset stores and `localStorage` in `beforeEach` following existing test setup.
- **Rationale**: Mirrors the existing test patterns (`reset-stores.ts`, Testing Library, store-state assertions) and covers every spec scenario without a backend.

## Risks / Trade-offs

- [Cart line actions target wrong line when a product appears twice] → Mitigation: mandatory `item.personalizacion` passing via a bound row helper + tests with two lines of the same product.
- [`removeItem(productoId)` without customization wiping all lines] → Mitigation: documented footgun and code review check; UI always calls the bound form.
- [Header badge count re-renders unrelated shell parts] → Mitigation: `useCartStore` selector returning `totalItems()` (primitive) and existing slice-subscription conventions.
- [Cart drawer open state accidentally persisted] → Mitigation: keep `partialize` persisting only `theme`; add a UI store test asserting `cartDrawerOpen` is absent from storage.
- [Stale prices in cart after catalog changes] → Mitigation: explicitly out of scope (price drift detection belongs to `11-orders-creation`); cart displays stored unit price.
- [Anonymous or non-client roles adding items without access to cart views] → Mitigation: add-to-cart control and shell cart button gated to authenticated `CLIENT`/`ADMIN` users, consistent with `/carrito` guard.
- [Currency formatting drift between pages] → Mitigation: single shared `formatPrice` helper with fixed 2 decimals used by cart and product detail.

## Migration Plan

No backend or storage migration. Deploy is a frontend-only change: the persisted `food-store-cart` schema (`version: 1`, `partialize: items`) is unchanged, so existing carts keep working. Rollback is reverting the frontend commit; stored cart data remains compatible with `02`'s store.

## Open Questions

- None blocking. Whether `11-orders-creation` should add a quick-add shortcut on catalog cards or a note input in the customization editor can be decided there without changing this change's specs.
