import { render, screen } from '@testing-library/react'
import { AxiosError, type AxiosAdapter } from 'axios'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { routes } from '@/app/router'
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

/**
 * Documents the current 401 limit that change 04 removes: the client clears the
 * session but does not redirect. When 04 registers the refresh handler, the request
 * is retried once and the router can navigate to /login; this test asserts the
 * pre-handler behaviour and must be updated together with that wiring.
 */
describe('401 seam integration', () => {
  beforeEach(() => {
    resetStores()
  })

  it('clears the session, does not retry and keeps the mounted route', async () => {
    const requests: string[] = []
    const adapter: AxiosAdapter = async (config) => {
      requests.push(config.url ?? '')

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

      throw new AxiosError('Request failed', '401', config, undefined, response)
    }

    const client = createApiClient({
      baseURL,
      getAccessToken: () => useAuthStore.getState().accessToken,
      adapter,
    })

    useAuthStore.getState().login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, user)

    const router = createMemoryRouter(routes, { initialEntries: ['/perfil'] })
    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { name: 'Mi perfil' })

    await expect(client.get('/perfil')).rejects.toMatchObject({ status: 401 })

    expect(requests).toEqual(['/perfil'])
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    expect(router.state.location.pathname).toBe('/perfil')
  })
})
