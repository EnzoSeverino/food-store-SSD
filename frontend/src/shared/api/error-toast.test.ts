import { beforeEach, describe, expect, it } from 'vitest'

import { shouldToast, toastError } from '@/shared/api/error-toast'
import {
  ApiError,
  CANCELED_ERROR_TYPE,
  NETWORK_ERROR_TYPE,
  UNEXPECTED_ERROR_TYPE,
} from '@/shared/api/problems'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

function apiError(status: number, type = 'urn:foodstore:error:test'): ApiError {
  return new ApiError({ status, type, title: `Status ${status}` })
}

function visibleMessages(): string[] {
  return useUiStore.getState().toasts.map((toast) => toast.message)
}

beforeEach(() => {
  resetStores()
})

describe('shouldToast', () => {
  it('toasts 403, 404, 429, 5xx and network failures', () => {
    expect(shouldToast(apiError(403))).toBe(true)
    expect(shouldToast(apiError(404))).toBe(true)
    expect(shouldToast(apiError(429))).toBe(true)
    expect(shouldToast(apiError(500))).toBe(true)
    expect(shouldToast(apiError(503))).toBe(true)
    expect(shouldToast(apiError(0, NETWORK_ERROR_TYPE))).toBe(true)
  })

  it('does not toast 400, 401, canceled or unknown client errors', () => {
    expect(shouldToast(apiError(400))).toBe(false)
    expect(shouldToast(apiError(401))).toBe(false)
    expect(shouldToast(apiError(0, CANCELED_ERROR_TYPE))).toBe(false)
    expect(shouldToast(apiError(418, UNEXPECTED_ERROR_TYPE))).toBe(false)
  })
})

describe('toastError', () => {
  it('pushes the mapped message as an error toast', () => {
    toastError(apiError(500))

    expect(visibleMessages()).toEqual(['Error interno, intentá de nuevo más tarde'])
    expect(useUiStore.getState().toasts[0].variant).toBe('error')
  })

  it('pushes the network message', () => {
    toastError(apiError(0, NETWORK_ERROR_TYPE))

    expect(visibleMessages()).toEqual(['No pudimos conectar con el servidor. Revisá tu conexión'])
  })

  it('does not push a 400', () => {
    toastError(apiError(400))

    expect(visibleMessages()).toEqual([])
  })

  it('does not push a 401', () => {
    toastError(apiError(401))

    expect(visibleMessages()).toEqual([])
  })

  it('does not duplicate a message that is already visible', () => {
    toastError(apiError(500))
    toastError(apiError(504))

    expect(visibleMessages()).toEqual(['Error interno, intentá de nuevo más tarde'])
  })

  it('ignores values that are not ApiError', () => {
    toastError(new Error('boom'))
    toastError('boom')

    expect(visibleMessages()).toEqual([])
  })
})
