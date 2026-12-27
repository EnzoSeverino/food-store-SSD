# carrito Specification

## Purpose

Lets a client assemble an order in a client-side shopping cart: add catalog products with a quantity, customize them by excluding ingredients the product actually contains, adjust or remove lines, clear the cart deliberately, and review a summary with accurate totals before checkout.

## Requirements

### Requirement: Add product to cart

The catalog UI SHALL let a client add an available, in-stock product to the cart with a quantity of at least 1. The added line MUST carry the product's identifier, name, unit price, image and quantity, and adding the same product with the same customization again MUST increment its quantity instead of duplicating the line.

#### Scenario: Add a product with quantity
- **WHEN** a client selects a quantity of 2 for an available product and confirms adding it to the cart
- **THEN** the cart contains one line for that product with quantity 2 and a calculated line subtotal

#### Scenario: Add the same product again
- **WHEN** a client adds a product that is already in the cart with the same customization
- **THEN** the existing line's quantity is incremented and no duplicate line is created

#### Scenario: Invalid quantity
- **WHEN** a client attempts to add a product with a quantity lower than 1
- **THEN** the product is not added to the cart

#### Scenario: Unavailable product cannot be added
- **WHEN** a product is unavailable or has no stock
- **THEN** the add-to-cart action is disabled and the product cannot be added

### Requirement: Restrict ingredient exclusions to the product's own ingredients

The product customization UI SHALL offer only the ingredients associated with that product (and marked removable) as exclusions. Selected exclusions MUST be stored on the cart line as an array of ingredient identifiers (optionally accompanied by their display names) and MUST be displayed in the cart and checkout summaries using readable ingredient names, falling back to the identifier for legacy persisted lines without stored names.

#### Scenario: Store selected exclusions
- **WHEN** a client excludes one or more of the product's ingredients before adding it to the cart
- **THEN** the cart line persists those ingredient identifiers as its exclusions

#### Scenario: Ingredients not belonging to the product cannot be excluded
- **WHEN** the product customization UI renders options for an addition
- **THEN** only ingredients associated with that product are offered, and no other ingredient identifier can be selected

#### Scenario: Different exclusion sets are separate lines
- **WHEN** a client adds the same product once without exclusions and once with an excluded ingredient
- **THEN** the cart holds two separate lines with their own customization

### Requirement: Update cart line quantity

The cart UI SHALL let a client change the quantity of a cart line to any integer of at least 1, recalculating its subtotal and the cart total immediately. Setting the quantity to 0 or less MUST remove the line from the cart.

#### Scenario: Increase a line quantity
- **WHEN** a client changes a line's quantity from 1 to 3
- **THEN** the line shows quantity 3 and its subtotal and the cart total reflect three units

#### Scenario: Set quantity to zero removes the line
- **WHEN** a client sets a cart line's quantity to 0
- **THEN** the line disappears from the cart and the totals are recalculated

### Requirement: Remove a cart line

The cart UI SHALL let a client remove an individual cart line. Removing a line MUST eliminate it from the cart and recalculate the cart totals.

#### Scenario: Remove one line
- **WHEN** a client removes one of several lines from the cart
- **THEN** that line is gone and the remaining lines and totals are unchanged except for the removed line's amount

### Requirement: Clear cart with confirmation

The cart UI SHALL let a client empty the whole cart only after confirming in a dialog. Cancelling the dialog MUST keep the cart unchanged; confirming MUST remove every line and leave the total at 0.

#### Scenario: Confirming clear
- **WHEN** a client chooses to clear the cart and confirms the dialog
- **THEN** all lines are removed and the cart total is 0

#### Scenario: Cancelling clear
- **WHEN** a client chooses to clear the cart and cancels the dialog
- **THEN** the cart keeps its lines and totals

### Requirement: Cart summary and empty state

The cart summary SHALL display for each line the product name, quantity, unit price, readable exclusion names (with identifier fallback for legacy lines) and line subtotal, plus the general total, with all monetary values shown to two decimals. When the cart is empty it MUST show an empty-state message with a link to the catalog.

#### Scenario: Review a non-empty cart
- **WHEN** a client opens the cart summary with lines in the cart
- **THEN** each line shows name, quantity, unit price, exclusions and subtotal, and the general total equals the sum of line subtotals to two decimals

#### Scenario: Empty cart state
- **WHEN** a client opens the cart with no lines
- **THEN** the UI shows an empty-state message and a link that navigates to the catalog

### Requirement: Cart access from the app shell and cart page

The authenticated app shell SHALL expose a cart control showing the current item count and opening the cart drawer, and the "Mi Carrito" navigation entry SHALL lead to a cart page rendering the same summary. Changes made in any cart view MUST be reflected in the others without a page reload.

#### Scenario: Open the drawer from the shell
- **WHEN** an authenticated client activates the cart control in the app shell
- **THEN** the cart drawer opens showing the current cart summary and the cart control displays the total item count

#### Scenario: Navigate to the cart page
- **WHEN** a client navigating as client opens "Mi Carrito"
- **THEN** the cart page renders the cart summary for the same cart state

### Requirement: Cart isolation across sessions

The persisted shopping cart (`food-store-cart`) MUST be cleared whenever `clearSessionState()` runs — on logout, session expiry, and login/registration — so that no user inherits cart lines from a previous user or session in the same browser tab.

#### Scenario: Logging out clears the cart
- **WHEN** User A adds items to the cart and logs out (or their session expires)
- **THEN** `useCartStore` becomes empty and `localStorage.getItem('food-store-cart')` is removed

#### Scenario: Switching accounts does not leak cart items
- **WHEN** User A adds items to the cart, logs out, and User B logs in in the same browser tab
- **THEN** User B sees an empty cart
