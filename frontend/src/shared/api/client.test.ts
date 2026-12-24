import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { API_TIMEOUT_MS, createApiClient, setErrorHandler } from '@/shared/api/client'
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

function clientWith(
  adapter: AxiosAdapter,
  onUnauthorized?: Parameters<typeof createApiClient>[0]['onUnauthorized'],
  onError?: Parameters<typeof createApiClient>[0]['onError'],
  onRetryUnauthorized?: Parameters<typeof createApiClient>[0]['onRetryUnauthorized'],
) {
  return createApiClient({
    baseURL,
    getAccessToken: () => useAuthStore.getState().accessToken,
    getSessionGeneration: () => useAuthStore.getState().sessionGeneration,
    onUnauthorized,
    onRetryUnauthorized,
    onError,
    adapter,
  })
}

const initialState = useAuthStore.getInitialState()

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
})

describe('createApiClient', () => {
  it('uses the configured base URL, timeout and withCredentials', () => {
    const { adapter } = adapterResponding(200, {})
    const client = clientWith(adapter)

    expect(client.defaults.baseURL).toBe(baseURL)
    expect(client.defaults.timeout).toBe(API_TIMEOUT_MS)
    expect(client.defaults.withCredentials).toBe(true)
  })

  it('attaches the bearer token from the session', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await client.get('/productos')

    expect(requests).toHaveLength(1)
    expect(requests[0].authorization).toBe('Bearer access-1')
  })

  it('strips any pre-existing Authorization header when there is no token', async () => {
    const { adapter, requests } = adapterResponding(200, [])
    const client = clientWith(adapter)

    await client.get('/productos', {
      headers: { Authorization: 'Bearer stale-token' },
    })

    expect(requests[0].authorization).toBeNull()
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
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toHaveLength(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('rejects a 401 marked skipAuthRefresh without the handler, logout or retry', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => true)
    const client = clientWith(adapter, onUnauthorized)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(
      client.post('/auth/login', {}, { skipAuthRefresh: true }),
    ).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).not.toHaveBeenCalled()
    expect(requests).toHaveLength(1)
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().user).toEqual(user)
  })

  it('retries once with the renewed token when the handler returns true', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => {
      useAuthStore.getState().updateTokens({ accessToken: 'access-2' })
      return true
    })
    const client = clientWith(adapter, onUnauthorized)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(2)
    expect(requests[0].authorization).toBe('Bearer access-1')
    expect(requests[1].authorization).toBe('Bearer access-2')
  })

  it('rejects a 401 that already was retried without a third attempt and notifies onRetryUnauthorized', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => true)
    const onRetryUnauthorized = vi.fn()
    const client = clientWith(adapter, onUnauthorized, undefined, onRetryUnauthorized)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(onRetryUnauthorized).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(2)
  })

  it('rejects without retrying when the handler returns false', async () => {
    const { adapter, requests } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const client = clientWith(adapter, async () => false)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toHaveLength(1)
  })
})

describe('error notifier', () => {
  it('notifies a final non-401 error exactly once', async () => {
    const { adapter } = adapterResponding(404, {
      type: 'urn:foodstore:error:not-found',
      title: 'No encontrado',
      status: 404,
    })
    const onError = vi.fn()
    const client = clientWith(adapter, undefined, onError)

    await expect(client.get('/productos/99')).rejects.toMatchObject({ status: 404 })

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toMatchObject({ status: 404 })
  })

  it('suppresses error notification when skipErrorToast is true', async () => {
    const { adapter } = adapterResponding(403, {
      type: 'urn:foodstore:error:forbidden',
      title: 'Prohibido',
      status: 403,
      detail: 'Cuenta desactivada',
    })
    const onError = vi.fn()
    const client = clientWith(adapter, undefined, onError)

    await expect(
      client.post('/auth/login', {}, { skipAuthRefresh: true, skipErrorToast: true }),
    ).rejects.toMatchObject({ status: 403 })

    expect(onError).not.toHaveBeenCalled()
  })

  it('ignores canceled requests without notifying onError', async () => {
    const adapter: AxiosAdapter = async () => {
      throw new AxiosError('canceled', 'ERR_CANCELED')
    }
    const onError = vi.fn()
    const client = clientWith(adapter, undefined, onError)

    await expect(client.get('/productos')).rejects.toMatchObject({ code: 'ERR_CANCELED' })

    expect(onError).not.toHaveBeenCalled()
  })

  it('notifies a network failure once', async () => {
    const adapter: AxiosAdapter = async () => {
      throw new AxiosError('Network Error', 'ERR_NETWORK')
    }
    const onError = vi.fn()
    const client = clientWith(adapter, undefined, onError)

    await expect(client.get('/productos')).rejects.toMatchObject({ status: 0 })

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toMatchObject({ type: 'urn:foodstore:error:network' })
  })

  it('never notifies a 401, not even one that was retried', async () => {
    const { adapter } = adapterResponding(401, {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    })
    const onUnauthorized = vi.fn(async () => {
      useAuthStore.getState().updateTokens({ accessToken: 'access-2' })
      return true
    })
    const onError = vi.fn()
    const client = clientWith(adapter, onUnauthorized, onError)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
  })

  it('does not notify a 401 the renewal recovered', async () => {
    const adapter: AxiosAdapter = async (config) => {
      const authorization = config.headers.get('Authorization')

      if (authorization === 'Bearer access-1') {
        throw new AxiosError('Request failed', '401', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          data: { type: 'urn:foodstore:error:unauthorized', title: 'No autorizado', status: 401 },
          headers: {},
          config,
        })
      }

      return { status: 200, statusText: 'OK', data: { id: 1 }, headers: {}, config }
    }
    const onUnauthorized = vi.fn(async () => {
      useAuthStore.getState().updateTokens({ accessToken: 'access-2' })
      return true
    })
    const onError = vi.fn()
    const client = clientWith(adapter, onUnauthorized, onError)
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)

    await expect(client.get('/perfil')).resolves.toMatchObject({ status: 200 })

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
  })

  it('notifies a final 400 once and leaves the filtering to the toast layer', async () => {
    const { adapter } = adapterResponding(400, {
      type: 'urn:foodstore:error:validation',
      title: 'La solicitud no es válida.',
      status: 400,
      errors: [{ field: 'body.email', message: 'El email no es válido.' }],
    })
    const onError = vi.fn()
    const client = clientWith(adapter, undefined, onError)

    await expect(client.post('/auth/register', {})).rejects.toMatchObject({ status: 400 })

    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('falls back to the globally installed handler when there is no onError', async () => {
    const { adapter } = adapterResponding(500, {
      type: 'urn:foodstore:error:internal',
      title: 'Error interno',
      status: 500,
    })
    const globalHandler = vi.fn()
    setErrorHandler(globalHandler)

    try {
      const client = clientWith(adapter)

      await expect(client.get('/productos')).rejects.toMatchObject({ status: 500 })

      expect(globalHandler).toHaveBeenCalledTimes(1)
      expect(globalHandler.mock.calls[0][0]).toMatchObject({ status: 500 })
    } finally {
      setErrorHandler(null)
    }
  })
})
