import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RequireAuth } from '@/app/guards/require-auth'
import { AppShellLayout } from '@/app/layouts/app-shell-layout'
import { HomePage } from '@/pages/home'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { PerfilPage } from '@/pages/perfil'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    logout: vi.fn().mockResolvedValue(undefined),
    getCategories: vi.fn().mockResolvedValue([]),
    getIngredients: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 }),
    getProducts: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 12 }),
  }
})

import { logout as logoutRequest } from '@/shared/api'

const mockedLogout = vi.mocked(logoutRequest)

function startSession(roles: Role[]) {
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
      { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
    )
}

function renderLayout(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<AppShellLayout />}>
            <Route path="/" element={<HomePage />} />
            {/* Same guard as the real router: logout must not race it. */}
            <Route element={<RequireAuth />}>
              <Route path="/perfil" element={<PerfilPage />} />
            </Route>
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  resetStores()
  mockedLogout.mockReset()
  mockedLogout.mockResolvedValue(undefined)
})

describe('AppShellLayout', () => {
  it('shows the anonymous menu on a public route without a session', () => {
    renderLayout('/')

    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })

  it('shows the role menu on a public route with a session', () => {
    startSession(['STOCK'])
    renderLayout('/')

    expect(screen.getByRole('link', { name: 'Productos' })).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
  })

  it('keeps the shell mounted while navigating internal routes', async () => {
    const actor = userEvent.setup()
    startSession(['CLIENT'])
    renderLayout('/')

    const banner = screen.getByRole('banner')

    await actor.click(screen.getByRole('link', { name: 'Mi Perfil' }))

    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBe(banner)
    expect(banner.isConnected).toBe(true)
  })

  it('ends on / without passing through /login when logging out of a private route', async () => {
    const actor = userEvent.setup()
    startSession(['CLIENT'])
    renderLayout('/perfil')

    await actor.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(
      await screen.findByRole('heading', { name: 'Encontrá tu próxima comida' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
    expect(useAuthStore.getState().accessToken).toBeNull()
  })

  it('ends on / even when the revocation request fails', async () => {
    const actor = userEvent.setup()
    mockedLogout.mockRejectedValueOnce(new Error('offline'))
    startSession(['CLIENT'])
    renderLayout('/perfil')

    await actor.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(
      await screen.findByRole('heading', { name: 'Encontrá tu próxima comida' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
    expect(useAuthStore.getState().accessToken).toBeNull()
  })
})
