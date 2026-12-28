import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppProviders } from '@/app/providers/app-providers'
import { resetSessionBootstrapForTests } from '@/app/providers/session-bootstrap'
import { routes } from '@/app/router'
import { installSessionHandlers } from '@/app/session'
import {
  api,
  ERROR_MESSAGES,
  getProducts,
  isCanceledError,
  login,
  me,
  setErrorHandler,
  setUnauthorizedHandler,
  type AuthUserResponse,
} from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { apiUrl, mswServer } from '@/test/msw/server'
import { resetStores } from '@/test/reset-stores'

const authUser: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

const authUserResponse: AuthUserResponse = {
  id: 7,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
  created_at: '2026-01-01T00:00:00Z',
}

function problemResponse(
  status: number,
  body: {
    type?: string
    title: string
    detail?: string
    errors?: Array<{ field: string; message: string }>
  },
) {
  return HttpResponse.json(
    {
      type: body.type ?? `urn:foodstore:error:http-${status}`,
      title: body.title,
      status,
      ...(body.detail !== undefined ? { detail: body.detail } : {}),
      ...(body.errors !== undefined ? { errors: body.errors } : {}),
    },
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  )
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

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

let originalBaseURL: string | undefined

beforeAll(() => {
  originalBaseURL = api.defaults.baseURL
  api.defaults.baseURL = `${window.location.origin}/api/v1`
  mswServer.listen({ onUnhandledFrame: 'error' })
})

beforeEach(() => {
  resetStores()
  resetSessionBootstrapForTests()
  setUnauthorizedHandler(null)
  setErrorHandler(null)
})

afterEach(() => {
  mswServer.resetHandlers()
  setUnauthorizedHandler(null)
  setErrorHandler(null)
  resetSessionBootstrapForTests()
  useUiStore.setState({ toasts: [] })
})

afterAll(() => {
  mswServer.close()
  api.defaults.baseURL = originalBaseURL
})

describe('HTTP integration with MSW (real Axios singleton + interceptors)', () => {
  it('deduplicates concurrent 401 refreshes into one call and retries all requests with the new token', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    let refreshCount = 0
    const refreshGate = deferred<void>()
    const seenAuthorizations: string[] = []
    const refreshCredentialsSeen: Array<string | null> = []

    mswServer.use(
      http.get(apiUrl('/auth/me'), ({ request }) => {
        const auth = request.headers.get('authorization') ?? 'none'
        seenAuthorizations.push(auth)

        if (auth === 'Bearer access-2') {
          return HttpResponse.json(authUserResponse)
        }

        return problemResponse(401, {
          type: 'urn:foodstore:error:unauthorized',
          title: 'Unauthorized',
        })
      }),
      http.post(apiUrl('/auth/refresh'), async ({ request }) => {
        refreshCount += 1
        refreshCredentialsSeen.push(request.headers.get('cookie'))
        await refreshGate.promise
        return HttpResponse.json({
          access_token: 'access-2',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }),
    )

    const requestsPromise = Promise.all([me(), me(), me()])

    await waitFor(() => expect(refreshCount).toBe(1))
    refreshGate.resolve()

    const results = await requestsPromise

    expect(results).toHaveLength(3)
    expect(results.every((item) => item.email === authUserResponse.email)).toBe(true)
    expect(refreshCount).toBe(1)
    expect(refreshCredentialsSeen).toHaveLength(1)
    expect(seenAuthorizations.filter((h) => h === 'Bearer access-1')).toHaveLength(3)
    expect(seenAuthorizations.filter((h) => h === 'Bearer access-2')).toHaveLength(3)
    expect(useAuthStore.getState().accessToken).toBe('access-2')
    expect(onSessionExpired).not.toHaveBeenCalled()
    expect(useUiStore.getState().toasts).toHaveLength(0)
  })

  it('preserves the session when /auth/refresh fails transiently with 503 or a network error', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    mswServer.use(
      http.get(apiUrl('/auth/me'), () =>
        problemResponse(401, {
          type: 'urn:foodstore:error:unauthorized',
          title: 'Unauthorized',
        }),
      ),
      http.post(apiUrl('/auth/refresh'), () =>
        problemResponse(503, {
          type: 'urn:foodstore:error:service-unavailable',
          title: 'Service Unavailable',
        }),
      ),
    )

    await expect(me()).rejects.toMatchObject({ status: 401 })
    expect(onSessionExpired).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().user).toEqual(authUser)

    mswServer.use(http.post(apiUrl('/auth/refresh'), () => HttpResponse.error()))

    await expect(me()).rejects.toMatchObject({ status: 401 })
    expect(onSessionExpired).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().user).toEqual(authUser)
  })

  it('clears the session and redirects to /login when /auth/refresh rejects with 401', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    mswServer.use(
      http.get(apiUrl('/auth/me'), () =>
        problemResponse(401, {
          type: 'urn:foodstore:error:unauthorized',
          title: 'Unauthorized',
        }),
      ),
      http.post(apiUrl('/auth/refresh'), () =>
        problemResponse(401, {
          type: 'urn:foodstore:error:unauthorized',
          title: 'Unauthorized',
        }),
      ),
      http.get(apiUrl('/users/me'), () => HttpResponse.json(authUserResponse)),
    )

    const router = createMemoryRouter(routes, { initialEntries: ['/perfil'] })
    render(<AppProviders queryClient={queryClient} router={router} />)

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(onSessionExpired).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('expires the session when a retried request still returns 401 after refresh', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    let refreshCount = 0
    mswServer.use(
      http.get(apiUrl('/auth/me'), () =>
        problemResponse(401, {
          type: 'urn:foodstore:error:unauthorized',
          title: 'Unauthorized',
        }),
      ),
      http.post(apiUrl('/auth/refresh'), () => {
        refreshCount += 1
        return HttpResponse.json({
          access_token: 'access-2',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }),
    )

    await expect(me()).rejects.toMatchObject({ status: 401 })

    expect(refreshCount).toBe(1)
    expect(onSessionExpired).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('maps RFC 7807 ProblemDetails into deduplicated global toasts and suppresses inline/400 errors', async () => {
    const queryClient = createTestQueryClient()
    installSessionHandlers({ queryClient, onSessionExpired: vi.fn() })
    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    mswServer.use(
      http.post(apiUrl('/auth/refresh'), () => problemResponse(401, { title: 'No session' })),
      http.get(apiUrl('/auth/me'), () => HttpResponse.json(authUserResponse)),
      http.get(apiUrl('/categorias'), () => HttpResponse.json([])),
      http.get(apiUrl('/configuracion/publica'), () =>
        HttpResponse.json({
          costo_envio: '500.00',
          horario_atencion: 'Lun a Dom 9-23',
          mensaje_sistema: 'Bienvenidos',
          zona_entrega: 'Centro',
        }),
      ),
      http.get(apiUrl('/productos'), () =>
        problemResponse(503, {
          type: 'urn:foodstore:error:service-unavailable',
          title: 'Service Unavailable',
          detail: 'Database unavailable',
        }),
      ),
      http.get(apiUrl('/productos/alergenos'), () =>
        problemResponse(429, {
          type: 'urn:foodstore:error:rate-limited',
          title: 'Too Many Requests',
        }),
      ),
      http.get(apiUrl('/productos/999'), () =>
        problemResponse(404, {
          type: 'urn:foodstore:error:not-found',
          title: 'Not Found',
        }),
      ),
      http.post(apiUrl('/auth/login'), () =>
        problemResponse(403, {
          type: 'urn:foodstore:error:forbidden',
          title: 'Forbidden',
          detail: 'Cuenta desactivada',
        }),
      ),
      http.get(apiUrl('/pedidos'), () =>
        problemResponse(400, {
          type: 'urn:foodstore:error:validation',
          title: 'Validation Error',
          errors: [{ field: 'desde', message: 'Fecha inválida' }],
        }),
      ),
    )

    const router = createMemoryRouter(routes, { initialEntries: ['/'] })
    render(<AppProviders queryClient={queryClient} router={router} />)

    await expect(getProducts()).rejects.toMatchObject({ status: 503 })
    await expect(getProducts()).rejects.toMatchObject({ status: 503 })
    expect(await screen.findAllByText(ERROR_MESSAGES.serviceUnavailable)).toHaveLength(1)

    await expect(api.get('/productos/alergenos')).rejects.toMatchObject({ status: 429 })
    expect(await screen.findByText(ERROR_MESSAGES.tooManyRequests)).toBeInTheDocument()

    await expect(api.get('/productos/999')).rejects.toMatchObject({ status: 404 })
    expect(await screen.findByText(ERROR_MESSAGES.notFound)).toBeInTheDocument()

    // 400 validation errors keep field errors and never raise a global toast.
    await expect(api.get('/pedidos')).rejects.toMatchObject({
      status: 400,
      errors: [{ field: 'desde', message: 'Fecha inválida' }],
    })

    // login() sets skipErrorToast: true so 403 account deactivated stays inline.
    await expect(
      login({ email: 'off@foodstore.test', password: 'Password123!' }),
    ).rejects.toMatchObject({
      status: 403,
      detail: 'Cuenta desactivada',
    })
    expect(screen.queryByText(ERROR_MESSAGES.forbidden)).not.toBeInTheDocument()
  })

  it('keeps AbortSignal cancellations silent with no toast and no logout', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    useAuthStore.getState().login({ accessToken: 'access-1' }, authUser)

    mswServer.use(
      http.get(apiUrl('/productos'), async ({ request }) => {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 2_000)
          request.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            resolve(undefined)
          })
        })
        return HttpResponse.json({ items: [], total: 0, skip: 0, limit: 20 })
      }),
    )

    const controller = new AbortController()
    const pending = getProducts(undefined, { signal: controller.signal })
    controller.abort()

    let caught: unknown
    try {
      await pending
    } catch (error) {
      caught = error
    }

    expect(isCanceledError(caught)).toBe(true)
    expect(useUiStore.getState().toasts).toHaveLength(0)
    expect(onSessionExpired).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('access-1')
  })

  it('hydrates an in-memory session via SessionBootstrap and HttpOnly cookie refresh on app load', async () => {
    const queryClient = createTestQueryClient()
    const onSessionExpired = vi.fn()
    installSessionHandlers({ queryClient, onSessionExpired })

    let refreshCalls = 0
    let meAuthHeader: string | null = null

    mswServer.use(
      http.post(apiUrl('/auth/refresh'), () => {
        refreshCalls += 1
        return HttpResponse.json({
          access_token: 'boot-token-1',
          token_type: 'bearer',
          expires_in: 1800,
        })
      }),
      http.get(apiUrl('/auth/me'), ({ request }) => {
        meAuthHeader = request.headers.get('authorization')
        return HttpResponse.json(authUserResponse)
      }),
      http.get(apiUrl('/users/me'), () => HttpResponse.json(authUserResponse)),
    )

    useAuthStore.getState().setHydrating(true)
    const router = createMemoryRouter(routes, { initialEntries: ['/perfil'] })
    render(<AppProviders queryClient={queryClient} router={router} />)

    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/perfil')
    expect(refreshCalls).toBe(1)
    expect(meAuthHeader).toBe('Bearer boot-token-1')
    expect(useAuthStore.getState().accessToken).toBe('boot-token-1')
    expect(useAuthStore.getState().user).toEqual(authUser)
    expect(onSessionExpired).not.toHaveBeenCalled()
  })
})
