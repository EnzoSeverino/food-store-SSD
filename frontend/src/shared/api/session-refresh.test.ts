import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TokenResponse } from '@/shared/api/auth'
import { createApiClient } from '@/shared/api/client'
import {
  createSessionRefreshHandler,
  type SessionRefreshHandler,
} from '@/shared/api/session-refresh'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

const baseURL = 'http://localhost:8000/api/v1'

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

function errorResponse(config: InternalAxiosRequestConfig, status: number): AxiosError {
  const response = {
    status,
    statusText: String(status),
    data: { type: 'urn:foodstore:error:test', title: `Error ${status}`, status },
    headers: {},
    config,
  }

  return new AxiosError('Request failed', String(status), config, undefined, response)
}

function ok<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return { status: 200, statusText: 'OK', data, headers: {}, config }
}

function buildClient(adapter: AxiosAdapter, expire: () => void | Promise<void> = vi.fn()) {
  let handler!: SessionRefreshHandler

  const client = createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    getSessionGeneration: () => useAuthStore.getState().sessionGeneration,
    onUnauthorized: (error, config) => handler(error, config),
    onRetryUnauthorized: (error, config) => handler.onRetryUnauthorized(error, config),
    adapter,
  })

  handler = createSessionRefreshHandler({
    refresh: async () => {
      const { data } = await client.post<TokenResponse>('/auth/refresh', undefined, {
        skipAuthRefresh: true,
        skipErrorToast: true,
      })

      return data
    },
    getSession: () => {
      const state = useAuthStore.getState()

      return {
        accessToken: state.accessToken,
        sessionGeneration: state.sessionGeneration,
      }
    },
    updateAccessToken: (accessToken) => useAuthStore.getState().updateTokens({ accessToken }),
    expire,
  })

  return { client, expire }
}

function startSession(accessToken = 'access-1', account = user) {
  useAuthStore.getState().login({ accessToken }, account)
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  resetStores()
})

describe('createSessionRefreshHandler', () => {
  it('renews once for a burst and retries every request', async () => {
    const refreshDeferred = deferred<TokenResponse>()
    const tokens: TokenResponse = {
      access_token: 'access-2',
      token_type: 'bearer',
      expires_in: 1800,
    }
    let refreshCalls = 0
    const authors: string[] = []

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1

        return ok(config, await refreshDeferred.promise)
      }

      const authorization = config.headers.get('Authorization')
      authors.push(typeof authorization === 'string' ? authorization : 'none')

      if (authorization === 'Bearer access-2') {
        return ok(config, { ok: true })
      }

      throw errorResponse(config, 401)
    }

    const { client } = buildClient(adapter)
    startSession()

    const requests = [client.get('/a'), client.get('/b'), client.get('/c')]
    await flush()

    expect(refreshCalls).toBe(1)

    refreshDeferred.resolve(tokens)

    await expect(Promise.all(requests)).resolves.toHaveLength(3)

    expect(refreshCalls).toBe(1)
    expect(authors.filter((value) => value === 'Bearer access-1')).toHaveLength(3)
    expect(authors.filter((value) => value === 'Bearer access-2')).toHaveLength(3)
    expect(useAuthStore.getState().accessToken).toBe('access-2')
  })

  it('expires once when the shared renewal fails with 401', async () => {
    const refreshDeferred = deferred<void>()
    let refreshCalls = 0

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1
        await refreshDeferred.promise
        throw errorResponse(config, 401)
      }

      throw errorResponse(config, 401)
    }

    const expire = vi.fn()
    const { client } = buildClient(adapter, expire)
    startSession()

    const requests = [client.get('/a'), client.get('/b'), client.get('/c')]
    await flush()

    expect(refreshCalls).toBe(1)

    refreshDeferred.resolve()

    const results = await Promise.allSettled(requests)

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(refreshCalls).toBe(1)
    expect(expire).toHaveBeenCalledTimes(1)
  })

  it('does NOT expire the session on network failure or 503 during refresh', async () => {
    for (const failure of ['network', '503'] as const) {
      resetStores()
      const expire = vi.fn()
      const adapter: AxiosAdapter = async (config) => {
        if (config.url === '/auth/refresh') {
          if (failure === 'network') {
            throw new AxiosError('Network Error', 'ERR_NETWORK', config)
          }
          throw errorResponse(config, 503)
        }
        throw errorResponse(config, 401)
      }

      const { client } = buildClient(adapter, expire)
      startSession()

      await expect(client.get('/a')).rejects.toMatchObject({ status: 401 })
      expect(expire).not.toHaveBeenCalled()
      expect(useAuthStore.getState().accessToken).toBe('access-1')
    }
  })

  it('skips a redundant refresh when another request already rotated the token', async () => {
    let refreshCalls = 0
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1
        return ok(config, {
          access_token: 'access-2',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }

      if (config.headers.get('Authorization') === 'Bearer access-2') {
        return ok(config, { ok: true })
      }

      // Simulate a late 401 arriving after token already rotated to access-2.
      useAuthStore.getState().updateTokens({ accessToken: 'access-2' })
      throw errorResponse(config, 401)
    }

    const { client } = buildClient(adapter)
    startSession('access-1')

    await expect(client.get('/late')).resolves.toMatchObject({ data: { ok: true } })
    expect(refreshCalls).toBe(0)
  })

  it('discards renewed tokens and rejects retry after logout', async () => {
    const refreshDeferred = deferred<TokenResponse>()
    let attempts = 0

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, await refreshDeferred.promise)
      }

      attempts += 1
      throw errorResponse(config, 401)
    }

    const { client } = buildClient(adapter)
    startSession()

    const request = client.get('/a')
    await flush()

    useAuthStore.getState().logout()
    refreshDeferred.resolve({
      access_token: 'access-2',
      token_type: 'bearer',
      expires_in: 1800,
    })

    await expect(request).rejects.toMatchObject({ status: 401 })
    expect(attempts).toBe(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
  })

  it('rejects the old request without replaying it under a new account after switch', async () => {
    const refreshDeferred = deferred<TokenResponse>()
    const seenHeaders: string[] = []

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, await refreshDeferred.promise)
      }

      const auth = config.headers.get('Authorization')
      seenHeaders.push(typeof auth === 'string' ? auth : 'none')

      if (auth === 'Bearer access-9') {
        return ok(config, { ok: true })
      }

      throw errorResponse(config, 401)
    }

    const { client } = buildClient(adapter)
    startSession('access-1', user)

    const request = client.get('/a')
    await flush()

    startSession('access-9', { ...user, id: 99, email: 'other@foodstore.test' })
    refreshDeferred.resolve({
      access_token: 'access-2',
      token_type: 'bearer',
      expires_in: 1800,
    })

    await expect(request).rejects.toMatchObject({ status: 401 })
    expect(seenHeaders).toEqual(['Bearer access-1'])
    expect(useAuthStore.getState().accessToken).toBe('access-9')
    expect(useAuthStore.getState().user?.id).toBe(99)
  })

  it('expires once without an access token and never calls refresh', async () => {
    const refreshCalls = vi.fn()
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls()
      }

      throw errorResponse(config, 401)
    }

    const expire = vi.fn()
    const { client } = buildClient(adapter, expire)
    useAuthStore.setState({ accessToken: null, user })

    const requests = [client.get('/a'), client.get('/b')]
    const results = await Promise.allSettled(requests)

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(refreshCalls).not.toHaveBeenCalled()
    expect(expire).toHaveBeenCalledTimes(1)
  })

  it('expires once and does not start a third attempt when the retry also returns 401', async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, {
          access_token: 'access-2',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }

      throw errorResponse(config, 401)
    }

    const expire = vi.fn()
    const { client } = buildClient(adapter, expire)
    startSession()

    await expect(client.get('/a')).rejects.toMatchObject({ status: 401 })
    expect(expire).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBe('access-2')
  })
})
