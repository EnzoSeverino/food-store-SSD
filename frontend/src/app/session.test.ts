import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installSessionHandlers, type SessionHandlerOptions } from '@/app/session'
import type { TokenResponse } from '@/shared/api'
import { createApiClient } from '@/shared/api/client'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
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
  refresh_token: 'refresh-2',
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
  useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)
}

function buildClient(
  adapter: AxiosAdapter,
  refresh: SessionHandlerOptions['refresh'],
  onSessionExpired: () => void,
) {
  const handler = installSessionHandlers({ refresh, onSessionExpired })

  return createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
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
    const handler = installSessionHandlers({ refresh, onSessionExpired })
    const client = createApiClient({
      baseURL,
      getAccessToken: () => useAuthStore.getState().accessToken,
      onUnauthorized: (error, config) => handler(error, config),
      adapter,
    })
    startSession()

    await expect(client.get('/perfil')).resolves.toBeDefined()

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledWith({ refresh_token: 'refresh-1' })
    expect(authors).toEqual(['Bearer access-1', 'Bearer access-2'])
    expect(useAuthStore.getState().accessToken).toBe('access-2')
    expect(useAuthStore.getState().refreshToken).toBe('refresh-2')
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('clears the session and redirects once when the refresh fails', async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw unauthorized(config)
    }

    const refresh = vi
      .fn<(payload: { refresh_token: string }) => Promise<TokenResponse>>()
      .mockRejectedValue(new Error('refresh rejected'))
    const onSessionExpired = vi.fn()
    const client = buildClient(adapter, refresh, onSessionExpired)
    startSession()

    const requests = [client.get('/a'), client.get('/b'), client.get('/c')]
    const results = await Promise.allSettled(requests)

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(onSessionExpired).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })
})
