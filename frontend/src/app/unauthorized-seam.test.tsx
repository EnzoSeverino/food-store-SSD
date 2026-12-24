import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { installSessionHandlers } from '@/app/session'
import { ApiError } from '@/shared/api/problems'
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

const renewedTokens = {
  access_token: 'access-2',
  token_type: 'bearer',
  expires_in: 1800,
}

function unauthorized(config: Parameters<AxiosAdapter>[0]): AxiosError {
  const response = {
    status: 401,
    statusText: 'Unauthorized',
    data: {
      type: 'urn:foodstore:error:unauthorized',
      title: 'No autorizado',
      status: 401,
    },
    headers: {},
    config,
  }

  return new AxiosError('Request failed', '401', config, undefined, response)
}

function ok<T>(config: Parameters<AxiosAdapter>[0], data: T): AxiosResponse<T> {
  return { status: 200, statusText: 'OK', data, headers: {}, config }
}

function renderAppAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })

  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return router
}

function startSession() {
  useAuthStore.getState().login({ accessToken: 'access-1' }, user)
}

beforeEach(() => {
  resetStores()
})

/**
 * Covers the client without a registered handler: the 401 clears the session,
 * the request is not retried and RequireAuth moves the router to /login.
 */
describe('401 seam without a handler', () => {
  it('clears the session, does not retry and lets the guard redirect to /login', async () => {
    const requests: string[] = []
    const adapter: AxiosAdapter = async (config) => {
      requests.push(config.url ?? '')

      throw unauthorized(config)
    }

    const client = createApiClient({
      baseURL,
      getAccessToken: () => useAuthStore.getState().accessToken,
      adapter,
    })

    startSession()
    const router = renderAppAt('/perfil')
    await screen.findByRole('heading', { name: 'Mi perfil' })

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toEqual(['/perfil'])
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    expect(router.state.location.pathname).toBe('/login')
  })
})

/**
 * Covers the handler installed by bootstrap: the 401 renews once, retries with
 * the new token and, when the renewal also fails, clears the session and asks
 * for a single redirect while the guard moves the router to /login.
 */
describe('401 seam with the installed handler', () => {
  it('retries the request with the renewed token and keeps the mounted route', async () => {
    const authors: string[] = []
    const adapter: AxiosAdapter = async (config) => {
      const authorization = config.headers.get('Authorization')
      authors.push(typeof authorization === 'string' ? authorization : 'none')

      if (authorization === 'Bearer access-2') {
        return ok(config, { ok: true })
      }

      throw unauthorized(config)
    }

    const refresh = vi.fn().mockResolvedValue(renewedTokens)
    const onSessionExpired = vi.fn()
    const handler = installSessionHandlers({ refresh, onSessionExpired })
    const client = createApiClient({
      baseURL,
      getAccessToken: () => useAuthStore.getState().accessToken,
      onUnauthorized: (error, config) => handler(error, config),
      adapter,
    })

    startSession()
    const router = renderAppAt('/perfil')
    await screen.findByRole('heading', { name: 'Mi perfil' })

    await expect(client.get('/perfil')).resolves.toBeDefined()

    expect(refresh).toHaveBeenCalledTimes(1)
    expect(authors).toEqual(['Bearer access-1', 'Bearer access-2'])
    expect(useAuthStore.getState().accessToken).toBe('access-2')
    expect(router.state.location.pathname).toBe('/perfil')
    expect(screen.getByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    expect(onSessionExpired).not.toHaveBeenCalled()
  })

  it('clears the session and redirects once when the renewal also fails', async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw unauthorized(config)
    }

    const refresh = vi.fn().mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:foodstore:error:unauthorized',
        title: 'No autorizado',
      }),
    )
    const onSessionExpired = vi.fn()
    const handler = installSessionHandlers({ refresh, onSessionExpired })
    const client = createApiClient({
      baseURL,
      getAccessToken: () => useAuthStore.getState().accessToken,
      onUnauthorized: (error, config) => handler(error, config),
      adapter,
    })

    startSession()
    const router = renderAppAt('/perfil')
    await screen.findByRole('heading', { name: 'Mi perfil' })

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(onSessionExpired).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión' }),
    ).toBeInTheDocument()
  })
})
