import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TokenResponse } from '@/shared/api/auth'
import { createApiClient, type UnauthorizedHandler } from '@/shared/api/client'
import { createSessionRefreshHandler } from '@/shared/api/session-refresh'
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

function buildClient(adapter: AxiosAdapter, expire: () => void | Promise<void> = vi.fn()) {
  let handler: UnauthorizedHandler = async () => false

  const client = createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    onUnauthorized: (error, config) => handler(error, config),
    adapter,
  })

  handler = createSessionRefreshHandler({
    refresh: async (payload) => {
      const { data } = await client.post<TokenResponse>('/auth/refresh', payload, {
        skipAuthRefresh: true,
      })

      return data
    },
    getSession: () => {
      const state = useAuthStore.getState()

      return { accessToken: state.accessToken, refreshToken: state.refreshToken }
    },
    updateTokens: (tokens) => useAuthStore.getState().updateTokens(tokens),
    expire,
  })

  return { client, expire }
}

function startSession(accessToken = 'access-1', refreshToken = 'refresh-1') {
  useAuthStore.getState().login({ accessToken, refreshToken }, user)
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
      refresh_token: 'refresh-2',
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

      throw unauthorized(config)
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
    expect(useAuthStore.getState().refreshToken).toBe('refresh-2')
  })

  it('expires once when the shared renewal fails', async () => {
    const refreshDeferred = deferred<void>()
    let refreshCalls = 0

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1
        await refreshDeferred.promise
        throw unauthorized(config)
      }

      throw unauthorized(config)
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

  it('discards the renewed tokens after logout', async () => {
    const refreshDeferred = deferred<TokenResponse>()

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, await refreshDeferred.promise)
      }

      if (config.headers.get('Authorization') === 'Bearer access-2') {
        return ok(config, { ok: true })
      }

      throw unauthorized(config)
    }

    const { client } = buildClient(adapter)
    startSession()

    const request = client.get('/a')
    await flush()

    useAuthStore.getState().logout()
    refreshDeferred.resolve({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      token_type: 'bearer',
      expires_in: 1800,
    })

    await expect(request).rejects.toMatchObject({ status: 401 })
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().refreshToken).toBeNull()
  })

  it('discards the renewed tokens after an account switch', async () => {
    const refreshDeferred = deferred<TokenResponse>()

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, await refreshDeferred.promise)
      }

      if (config.headers.get('Authorization') === 'Bearer access-9') {
        return ok(config, { ok: true })
      }

      throw unauthorized(config)
    }

    const { client } = buildClient(adapter)
    startSession()

    const request = client.get('/a')
    await flush()

    startSession('access-9', 'refresh-9')
    refreshDeferred.resolve({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      token_type: 'bearer',
      expires_in: 1800,
    })

    await expect(request).resolves.toBeDefined()
    expect(useAuthStore.getState().accessToken).toBe('access-9')
    expect(useAuthStore.getState().refreshToken).toBe('refresh-9')
  })

  it('expires once without a refresh token and never calls refresh', async () => {
    const refreshCalls = vi.fn()
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls()
      }

      throw unauthorized(config)
    }

    const expire = vi.fn()
    const { client } = buildClient(adapter, expire)
    useAuthStore.setState({ accessToken: 'access-1', refreshToken: null, user })

    const requests = [client.get('/a'), client.get('/b')]
    const results = await Promise.allSettled(requests)

    expect(results.every((result) => result.status === 'rejected')).toBe(true)
    expect(refreshCalls).not.toHaveBeenCalled()
    expect(expire).toHaveBeenCalledTimes(1)
  })

  it('does not start a third attempt after the retry fails again', async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        return ok(config, {
          access_token: 'access-2',
          refresh_token: 'refresh-2',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }

      throw unauthorized(config)
    }

    const expire = vi.fn()
    const { client } = buildClient(adapter, expire)
    startSession()

    await expect(client.get('/a')).rejects.toMatchObject({ status: 401 })
    expect(expire).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('access-2')
  })
})
