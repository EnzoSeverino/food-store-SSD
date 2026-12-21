export const CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY = 'food-store-checkout-pedido-id'

function getSessionStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') {
      return null
    }

    return window.sessionStorage
  } catch {
    return null
  }
}

export function readConfirmationPedidoId(): number | null {
  const storage = getSessionStorage()

  if (!storage) {
    return null
  }

  try {
    const raw = storage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)

    if (raw === null) {
      return null
    }

    const trimmed = raw.trim()

    if (!/^\d+$/.test(trimmed)) {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    const parsed = Number(trimmed)

    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    return parsed
  } catch {
    return null
  }
}

export function writeConfirmationPedidoId(pedidoId: number): void {
  if (!Number.isSafeInteger(pedidoId) || pedidoId <= 0) {
    return
  }

  const storage = getSessionStorage()

  if (!storage) {
    return
  }

  try {
    storage.setItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, String(pedidoId))
  } catch {
    // Storage can be unavailable or full; confirmation still works in memory.
  }
}

export function clearConfirmationPedidoId(): void {
  const storage = getSessionStorage()

  if (!storage) {
    return
  }

  try {
    storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
  } catch {
    // Ignore storage access failures.
  }
}
