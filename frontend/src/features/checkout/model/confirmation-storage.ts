import {
  CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
  clearConfirmationStorage,
} from '@/shared/lib/session-cleanup'
import { useAuthStore } from '@/shared/stores/auth-store'

export { CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY }

interface StoredConfirmation {
  pedidoId: number
  userId: number
}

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

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export function readConfirmationPedidoId(currentUserId?: number | null): number | null {
  const storage = getSessionStorage()

  if (!storage) {
    return null
  }

  try {
    const raw = storage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)

    if (raw === null) {
      return null
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    if (typeof parsed !== 'object' || parsed === null) {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    const { pedidoId, userId } = parsed as Partial<StoredConfirmation>

    if (!isPositiveSafeInt(pedidoId) || !isPositiveSafeInt(userId)) {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    if (currentUserId === null || currentUserId === undefined) {
      return null
    }

    if (userId !== currentUserId) {
      storage.removeItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)
      return null
    }

    return pedidoId
  } catch {
    return null
  }
}

export function writeConfirmationPedidoId(pedidoId: number, userId?: number | null): void {
  const resolvedUserId = userId ?? useAuthStore.getState().user?.id

  if (!isPositiveSafeInt(pedidoId) || !isPositiveSafeInt(resolvedUserId)) {
    return
  }

  const storage = getSessionStorage()

  if (!storage) {
    return
  }

  try {
    const payload: StoredConfirmation = { pedidoId, userId: resolvedUserId }
    storage.setItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, JSON.stringify(payload))
  } catch {
    // Storage can be unavailable or full; confirmation still works in memory.
  }
}

export function clearConfirmationPedidoId(): void {
  clearConfirmationStorage()
}
