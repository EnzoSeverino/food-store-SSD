import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { NAV_GROUPS } from '@/shared/config/navigation'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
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

import { getCategories } from '@/shared/api'

const mockedGetCategories = vi.mocked(getCategories)

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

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

const roleRoutePaths = NAV_GROUPS.flatMap((group) => group.items)
  .map((item) => item.path)
  .filter((path) => path !== '/')

beforeEach(() => {
  resetStores()
})

describe('router tree', () => {
  it('declares a single shell instead of two layouts', () => {
    expect(routes).toHaveLength(1)
    expect(routes[0].path).toBeUndefined()
    expect(routes[0].children?.map((route) => route.path)).toContain('*')
  })

  it.each(['/', '/login', '/register'])('renders %s inside the shell without a session', async (path) => {
    const router = renderAt(path)

    expect(await screen.findByRole('banner')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(path)
    expect(screen.getByRole('link', { name: /Cat/ })).toBeInTheDocument()
  })

  it('renders the home page at /', async () => {
    renderAt('/')

    expect(await screen.findByRole('heading', { name: 'Encontrá tu próxima comida' })).toBeInTheDocument()
  })

  it('redirects /perfil to the login page without a session', async () => {
    const router = renderAt('/perfil')

    expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.state).toMatchObject({ from: '/perfil' })
  })

  it.each(roleRoutePaths)('guards the %s role route behind a session', async (path) => {
    const router = renderAt(path)

    expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('renders the 404 page inside the shell for an unknown route', async () => {
    renderAt('/ruta-inexistente')

    expect(await screen.findByRole('heading', { name: /gina no encontrada/ })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })
})

describe('role routing', () => {
  it('shows the 403 inside the shell without redirecting', async () => {
    signInWith(['CLIENT'])
    const router = renderAt('/admin/usuarios')

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/admin/usuarios')
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('renders the ADMIN placeholder route inside the shell', async () => {
    signInWith(['ADMIN'])
    renderAt('/admin/metricas')

    expect(await screen.findByRole('heading', { name: /M.tricas/ })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeInTheDocument()
  })

  it('lets ADMIN into a stock route', async () => {
    signInWith(['ADMIN'])
    renderAt('/gestion/stock')

    expect(await screen.findByRole('heading', { name: 'Stock' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('renders the categories management page for a stock role', async () => {
    mockedGetCategories.mockResolvedValueOnce([
      { id: 1, nombre: 'Bebidas', padre_id: null, subcategories: [] },
    ])
    signInWith(['STOCK'])
    renderAt('/gestion/categorias')

    expect(await screen.findByRole('heading', { name: /Categor/ })).toBeInTheDocument()
    expect(await screen.findByText('Bebidas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nueva categor/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('lets ADMIN into a client route', async () => {
    signInWith(['ADMIN'])
    renderAt('/carrito')

    expect(await screen.findByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('renders the cart page summary and empty state for a client', async () => {
    signInWith(['CLIENT'])
    renderAt('/carrito')

    expect(await screen.findByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/')
  })

  it('shows cart lines on the cart page for a client with items', async () => {
    useCartStore.getState().addItem({ id: 1, nombre: 'Hamburguesa', precio: 12.5 }, 2)
    signInWith(['CLIENT'])
    renderAt('/carrito')

    expect(await screen.findByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.getByText('Hamburguesa')).toBeInTheDocument()
  })

  it.each(['PEDIDOS', 'ADMIN'] as const)(
    'renders the order management page for %s at /gestion/pedidos',
    async (role) => {
      signInWith([role])
      renderAt('/gestion/pedidos')

      expect(await screen.findByRole('heading', { name: 'Panel de Pedidos' })).toBeInTheDocument()
      expect(screen.getByLabelText('Número de pedido')).toBeInTheDocument()
      expect(
        screen.queryByText('La sección Panel de Pedidos llega con su feature.'),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it('denies CLIENT access to /gestion/pedidos with a 403 page', async () => {
    signInWith(['CLIENT'])
    renderAt('/gestion/pedidos')

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Panel de Pedidos' })).not.toBeInTheDocument()
  })

  it('denies STOCK access to a client route', async () => {
    signInWith(['STOCK'])
    renderAt('/carrito')

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
  })

  it('renders an authenticated-only route for a role without that menu option', async () => {
    signInWith(['STOCK'])
    renderAt('/perfil')

    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
  })
})





