import { QueryClient } from '@tanstack/react-query'
import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installSessionHandlers, type SessionHandlerOptions } from '@/app/session'
import { ApiError, type TokenResponse } from '@/shared/api'
import { createApiClient } from '@/shared/api/client'
import { CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY } from '@/shared/lib/session-cleanup'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

const baseURL = 'http://localhost:8000/api/v1'

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

const tokens: TokenResponse = {
  access_token: 'access-2',
  token_type: 'bearer',
  expires_in: 1800,
}

function unauthorized(config: InternalAxiosRequestConfig): AxiosError {
  const response = {
    status: 401,
    statusText: 'Unauthorized',
    data: { type: 'urn:foodstore:error:unauthorized', title: 'No autorizado', status: 401 },
    headers: {},
    config,
  }

  return new AxiosError('Request failed', '401', config, undefined, response)
}

function ok<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return { status: 200, statusText: 'OK', data, headers: {}, config }
}

function startSession() {
  useAuthStore.getState().login({ accessToken: 'access-1' }, user)
}

function buildClient(
  adapter: AxiosAdapter,
  refresh: SessionHandlerOptions['refresh'],
  onSessionExpired: () => void,
  queryClient?: QueryClient,
) {
  const handler = installSessionHandlers({ refresh, onSessionExpired, queryClient })

  return createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    getSessionGeneration: () => useAuthStore.getState().sessionGeneration,
    onUnauthorized: (error, config) => handler(error, config),
    adapter,
  })
}

beforeEach(() => {
  resetStores()
})

describe('installSessionHandlers', () => {
  it('retries the request once with the renewed token', async () => {
    const authors: string[] = []
    const adapter: AxiosAdapter = async (config) => {
      const authorization = config.headers.get('Authorization')
      const header = typeof authorization === 'string' ? authorization : 'none'
      authors.push(header)

      if (header === 'Bearer access-2') {
        return ok(config, { ok: true })
      }

      throw unauthorized(config)
    }

    const refresh = vi.fn().mockResolvedValue(tokens)
    const onSessionExpired = vi.fn()
    const client = buildClient(adapter, refresh, onSessionExpired)
    startSession()

    await expect(client.get('/perfil')).resolves.toBeDefined()

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledWith()
    expect(authors).toEqual(['Bearer access-1', 'Bearer access-2'])
    expect(useAuthStore.getState().accessToken).toBe('access-2')
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('clears session, cache, confirmation storage and drawers once when refresh returns 401', async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw unauthorized(config)
    }

    const refresh = vi.fn<() => Promise<TokenResponse>>().mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:foodstore:error:unauthorized',
        title: 'No autorizado',
      }),
    )
    const onSessionExpired = vi.fn()
    const queryClient = new QueryClient()
    queryClient.setQueryData(['pedidos'], [{ id: 1 }])
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 1, userId: 7 }),
    )
    useUiStore.getState().openCartDrawer()
    useUiStore.getState().setSidebarOpen(true)

    const client = buildClient(adapter, refresh, onSessionExpired, queryClient)
    startSession()

    const requests = [client.get('/a'), client.get('/b'), client.get('/c')]
    const results = await Promise.allSettled(requests)

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(onSessionExpired).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    expect(queryClient.getQueryData(['pedidos'])).toBeUndefined()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(useUiStore.getState().sidebarOpen).toBe(false)
  })
})
