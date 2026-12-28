import { useUiStore } from '@/shared/stores/ui-store'

import { errorMessageFor } from './error-messages'
import { CANCELED_ERROR_TYPE, isApiError, type ApiError } from './problems'

/** 400 belongs to the form, 401 to the session flow, and cancellations are silent. */
export function shouldToast(error: ApiError): boolean {
  if (error.type === CANCELED_ERROR_TYPE) {
    return false
  }

  if (error.status === 0) {
    return true
  }

  return error.status === 403 || error.status === 404 || error.status === 429 || error.status >= 500
}

/**
 * Global error notifier installed next to the session handler. It converts the
 * final error into the mapped message and queues a single non-blocking toast
 * when the status warrants it, skipping a message that is already visible.
 */
export function toastError(error: unknown): void {
  if (!isApiError(error) || !shouldToast(error)) {
    return
  }

  const { message } = errorMessageFor(error)
  const { toasts, pushToast } = useUiStore.getState()

  if (toasts.some((toast) => toast.message === message)) {
    return
  }

  pushToast({ message, variant: 'error' })
}
