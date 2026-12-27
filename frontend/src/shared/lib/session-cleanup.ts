import type { QueryClient } from '@tanstack/react-query'

import { purgeLegacyAuthStorage, useAuthStore } from '@/shared/stores/auth-store'
import { CART_STORAGE_KEY, useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'

export const CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY = 'food-store-checkout-pedido-id'

export function clearConfirmationStorage(): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
    }
  } catch {
    // Ignore storage access failures.
  }
}

function clearCartStorage(): void {
  useCartStore.getState().clearCart()
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(CART_STORAGE_KEY)
    }
  } catch {
    // Ignore storage access failures.
  }
}

export interface ClearSessionStateOptions {
  queryClient?: QueryClient
  /** Keep the newly authenticated session intact (used right after login/register). */
  preserveAuth?: boolean
}

/**
 * Central cleanup executed on login, register, logout and session expiry.
 * Clears cached server data, the shopping cart (`food-store-cart`), checkout
 * confirmation storage and transient UI drawers to prevent cross-account leakage.
 */
export function clearSessionState(options: ClearSessionStateOptions = {}): void {
  if (!options.preserveAuth) {
    useAuthStore.getState().logout()
  }

  purgeLegacyAuthStorage()
  clearCartStorage()
  clearConfirmationStorage()

  const ui = useUiStore.getState()
  ui.setSidebarOpen(false)
  ui.closeCartDrawer()

  options.queryClient?.clear()
}
