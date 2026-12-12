import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { API_TIMEOUT_MS, createApiClient } from '@/shared/api/client'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'

const baseURL = 'http://localhost:8000/api/v1'
const user: AuthUser = { id: 1, nombre: 'Ada', email: 'ada@foodstore.test', roles: ['CLIENT'] }

interface RecordedRequest {
  url: string
  authorization: string | null
}

function adapterResponding(
  status: number,
  data: unknown,
  options: { onRequest?: (config: InternalAxiosRequestConfig) => void } = {},
): { adapter: AxiosAdapter; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = []

  const adapter: AxiosAdapter = async (config) => {
    const authorization = config.headers.get('Authorization')
    requests.push({
      url: axios.getUri(config),
      authorization: typeof authorization === 'string' ? authorization : null,
    })
    options.onRequest?.(config)

    if (status >= 400) {
      const response = { status, statusText: '', data, headers: {}, config }

      throw new AxiosError('Request failed', String(status), config, undefined, response)
    }

    return { status, statusText: 'OK', data, headers: {}, config }
  }

  return { adapter, requests }
}

function clientWith(adapter: AxiosAdapter, onUnauthorized?: Parameters<typeof createApiClient>[0]['onUnauthorized']) {
  return createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    onUnauthorized,
    adapter,
  })
}

const initialState = useAuthStore.getInitialState()

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
})

describe('createApiClient', () => {
  it('uses the configured base URL and timeout', () => {
    const { adapter } = adapterResponding(200, {})
    const client = clientWith(adapter)

    expect(client.defaults.baseURL).toBe(baseURL)
    expect(client.defaults.timeout).toBe(API_TIMEOUT_MS)
  })

  it('attaches the bearer token from the session', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)
    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    await client.get('/productos')

    expect(requests).toHaveLength(1)
    expect(requests[0].authorization).toBe('Bearer access-1')
  })

  it('omits the authorization header without a session', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)

    await client.get('/productos')

    expect(requests[0].authorization).toBeNull()
  })

  it('resolves a relative path against the versioned base URL', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)

    await client.get('/productos')

    expect(requests[0].url).toBe('http://localhost:8000/api/v1/productos')
  })

  it('resolves a path without the leading slash to the same URL', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)

    await client.get('productos')

    expect(requests[0].url).toBe('http://localhost:8000/api/v1/productos')
  })

  it('clears the session and does not retry a 401 when there is no handler', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const client = clientWith(adapter)
    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toHaveLength(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('retries once with the renewed token when the handler returns true', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => {
      useAuthStore.getState().updateTokens({ accessToken: 'access-2', refreshToken: 'refresh-2' })
      return true
    })
    const client = clientWith(adapter, onUnauthorized)
    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(2)
    expect(requests[0].authorization).toBe('Bearer access-1')
    expect(requests[1].authorization).toBe('Bearer access-2')
  })

  it('rejects a 401 that already was retried without a third attempt', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => true)
    const client = clientWith(adapter, onUnauthorized)
    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(2)
  })

  it('rejects without retrying when the handler returns false', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const client = clientWith(adapter, async () => false)
    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toHaveLength(1)
  })
})
