import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getMyAddresses: vi.fn().mockResolvedValue([
      {
        id: 1,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: null,
        ciudad: 'Springfield',
        codigo_postal: '1234',
        es_principal: true,
      },
    ]),
    createAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
    setPrincipalAddress: vi.fn(),
  }
})

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } } })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

function signInWith(roles: Role[]) {
  useAuthStore.getState().login(
    { accessToken: 'access-1', refreshToken: 'refresh-1' },
    { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
  )
}

beforeEach(() => {
  resetStores()
})

describe('Mis direcciones route', () => {
  it('redirects guests to login', async () => {
    const router = renderAt('/direcciones')
    expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('renders the addresses page for an authenticated user', async () => {
    signInWith(['CLIENT'])
    renderAt('/direcciones')

    expect(await screen.findByRole('heading', { name: 'Mis direcciones' })).toBeInTheDocument()
    expect(await screen.findByText(/Av. Siempre Viva 742/)).toBeInTheDocument()
    expect(screen.getByText('Predeterminada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar dirección' })).toBeInTheDocument()
  })
})
