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
    getCatalogAllergens: vi.fn().mockResolvedValue([]),
    getPublicConfiguracion: vi.fn().mockResolvedValue({
      costo_envio: 0,
      horario_atencion: '',
      mensaje_sistema: '',
      zona_entrega: '',
    }),
    getIngredients: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 }),
    getProducts: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 12 }),
    getPedidos: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 }),
    getAdminUsers: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 }),
    getMetricasResumen: vi.fn().mockResolvedValue({
      desde: null,
      hasta: null,
      total_ventas: 0,
      cantidad_pedidos: 0,
      usuarios_registrados: 0,
      pedidos_por_estado: [],
      productos_top: [],
    }),
    getMetricasVentas: vi.fn().mockResolvedValue({
      granularidad: 'dia',
      desde: null,
      hasta: null,
      puntos: [],
    }),
    getMetricasProductosTop: vi.fn().mockResolvedValue({
      top: 10,
      desde: null,
      hasta: null,
      items: [],
    }),
    getMetricasPedidosPorEstado: vi.fn().mockResolvedValue({
      desde: null,
      hasta: null,
      total: 0,
      items: [],
    }),
    getConfiguracion: vi.fn().mockResolvedValue({
      items: [
        {
          clave: 'costo_envio',
          valor: '50.00',
          tipo: 'decimal',
          actualizado_por_id: null,
          actualizado_por: null,
          actualizado_en: null,
        },
        {
          clave: 'horario_atencion',
          valor: 'Lunes a domingo de 09:00 a 23:00',
          tipo: 'texto',
          actualizado_por_id: null,
          actualizado_por: null,
          actualizado_en: null,
        },
        {
          clave: 'mensaje_sistema',
          valor: 'Bienvenido a Food Store',
          tipo: 'texto',
          actualizado_por_id: null,
          actualizado_por: null,
          actualizado_en: null,
        },
        {
          clave: 'zona_entrega',
          valor: 'Ciudad Autónoma de Buenos Aires',
          tipo: 'texto',
          actualizado_por_id: null,
          actualizado_por: null,
          actualizado_en: null,
        },
      ],
    }),
    updateConfiguracion: vi.fn(),
    getPedido: vi.fn().mockResolvedValue({
      id: 15,
      estado_codigo: 'EN_PREP',
      forma_pago_codigo: 'EFECTIVO',
      notas: null,
      direccion_snapshot: {
        direccion_id: 4,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: '2B',
        ciudad: 'Springfield',
        codigo_postal: '1234',
      },
      cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@example.com' },
      items: [
        {
          producto_id: 10,
          nombre_snapshot: 'Milanesa',
          precio_snapshot: 1250,
          cantidad: 2,
          personalizacion: [],
          exclusiones: [],
          nota: null,
          subtotal: 2500,
        },
      ],
      historial: [],
      subtotal: 2500,
      costo_envio: 50,
      total: 2550,
      pago: null,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    }),
    getPago: vi.fn().mockResolvedValue({
      id: 1,
      pedido_id: 15,
      mp_payment_id: 'ORD-123',
      mp_status: 'approved',
      mp_status_detail: 'accredited',
      external_reference: '15',
      monto: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:01:00Z',
    }),
    crearPago: vi.fn(),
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
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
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
  it('declares an auth layout for /login and /register and a single shell for the rest of the app', () => {
    expect(routes).toHaveLength(2)
    expect(routes[0].path).toBeUndefined()
    expect(routes[0].children?.map((route) => route.path)).toEqual(['/login', '/register'])
    expect(routes[1].path).toBeUndefined()
    expect(routes[1].children?.map((route) => route.path)).toContain('*')
  })

  it('renders / inside the shell without a session', async () => {
    const router = renderAt('/')

    expect(await screen.findByRole('banner')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: /Cat/ })).toBeInTheDocument()
  })

  it.each(['/login', '/register'])(
    'renders %s in a clean auth layout without the app shell banner',
    async (path) => {
      const router = renderAt(path)

      expect(
        await screen.findByRole('heading', {
          name: path === '/login' ? 'Iniciar sesión' : 'Crear cuenta',
        }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(path)
      expect(screen.queryByRole('banner')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute('href', '/')
    },
  )

  it.each([
    ['CLIENT', '/login', '/'],
    ['CLIENT', '/register', '/'],
    ['ADMIN', '/login', '/admin/metricas'],
    ['ADMIN', '/register', '/admin/metricas'],
  ] as const)(
    'redirects an already authenticated %s user from %s to %s',
    async (role, path, expectedHome) => {
      signInWith([role])
      const router = renderAt(path)

      expect(router.state.location.pathname).toBe(expectedHome)
    },
  )

  it('renders the home page at /', async () => {
    renderAt('/')

    expect(
      await screen.findByRole('heading', { name: 'Encontrá tu próxima comida' }),
    ).toBeInTheDocument()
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

  it.each(['/carrito', '/pedidos', '/direcciones', '/perfil'])(
    'renders frequent client route %s eagerly without showing RouteFallback',
    (path) => {
      signInWith(['CLIENT'])
      renderAt(path)

      expect(screen.queryByText('Cargando página...')).not.toBeInTheDocument()
      expect(screen.getByRole('banner')).toBeInTheDocument()
    },
  )
})

describe('role routing', () => {
  it('shows the 403 inside the shell without redirecting', async () => {
    signInWith(['CLIENT'])
    const router = renderAt('/admin/usuarios')

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/admin/usuarios')
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('renders the admin metrics dashboard for ADMIN without the placeholder', async () => {
    signInWith(['ADMIN'])
    renderAt('/admin/metricas')

    expect(
      await screen.findByRole('heading', { name: 'Métricas' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeInTheDocument()
    expect(screen.getByLabelText('Desde')).toBeInTheDocument()
    expect(screen.getByLabelText('Granularidad')).toBeInTheDocument()
    expect(
      await screen.findByText('No hay ventas para el período seleccionado.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('La sección Métricas llega con su feature.')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it.each(['CLIENT', 'STOCK', 'PEDIDOS'] as const)(
    'denies %s access to /admin/metricas with a 403 page',
    async (role) => {
      signInWith([role])
      renderAt('/admin/metricas')

      expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Desde')).not.toBeInTheDocument()
      expect(
        screen.queryByText('La sección Métricas llega con su feature.'),
      ).not.toBeInTheDocument()
    },
  )

  it('renders the admin users page for ADMIN without the placeholder', async () => {
    signInWith(['ADMIN'])
    renderAt('/admin/usuarios')

    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
    expect(await screen.findByText('No hay usuarios para mostrar.')).toBeInTheDocument()
    expect(screen.queryByText('La sección Usuarios llega con su feature.')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it.each(['CLIENT', 'STOCK', 'PEDIDOS'] as const)(
    'denies %s access to /admin/usuarios with a 403 page',
    async (role) => {
      signInWith([role])
      renderAt('/admin/usuarios')

      expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Usuarios' })).not.toBeInTheDocument()
    },
  )

  it('renders the admin configuration page for ADMIN without the placeholder', async () => {
    signInWith(['ADMIN'])
    renderAt('/admin/configuracion')

    expect(await screen.findByRole('heading', { name: 'Configuración' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Costo de envío')).toBeInTheDocument()
    expect(screen.getByLabelText('Zona de entrega')).toBeInTheDocument()
    expect(
      screen.queryByText('La sección Configuración llega con su feature.'),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it.each(['CLIENT', 'STOCK', 'PEDIDOS'] as const)(
    'denies %s access to /admin/configuracion with a 403 page',
    async (role) => {
      signInWith([role])
      renderAt('/admin/configuracion')

      expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Configuración' })).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Costo de envío')).not.toBeInTheDocument()
    },
  )

  it('lets ADMIN into a stock route', async () => {
    signInWith(['ADMIN'])
    renderAt('/gestion/stock')

    expect(
      await screen.findByRole('heading', { name: 'Inventario y control de stock' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('renders the categories management page for a stock role', async () => {
    mockedGetCategories.mockResolvedValueOnce([
      { id: 1, nombre: 'Bebidas', padre_id: null, subcategories: [] },
    ])
    signInWith(['STOCK'])
    renderAt('/gestion/categorias')

    expect(
      await screen.findByRole('heading', { name: 'Gestión de categorías' }),
    ).toBeInTheDocument()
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
      expect(screen.getByLabelText('Estado')).toBeInTheDocument()
      expect(screen.getByLabelText('Buscar pedido o cliente')).toBeInTheDocument()
      expect(await screen.findByText('No hay pedidos para mostrar.')).toBeInTheDocument()
      expect(
        screen.queryByText('La sección Panel de Pedidos llega con su feature.'),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it.each(['CLIENT', 'STOCK'] as const)(
    'denies %s access to /gestion/pedidos with a 403 page',
    async (role) => {
      signInWith([role])
      renderAt('/gestion/pedidos')

      expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Panel de Pedidos' })).not.toBeInTheDocument()
    },
  )

  it('redirects /pedidos/15 to the login page without a session', async () => {
    const router = renderAt('/pedidos/15')

    expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it.each(['CLIENT', 'ADMIN'] as const)(
    'renders the client orders page for %s at /pedidos',
    async (role) => {
      signInWith([role])
      renderAt('/pedidos')

      expect(await screen.findByRole('heading', { name: 'Mis pedidos' })).toBeInTheDocument()
      expect(await screen.findByText('No hay pedidos para mostrar.')).toBeInTheDocument()
      expect(
        screen.queryByText('La sección Mis Pedidos llega con su feature.'),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it.each(['CLIENT', 'ADMIN'] as const)(
    'renders the order detail page for %s at /pedidos/15',
    async (role) => {
      signInWith([role])
      renderAt('/pedidos/15')

      expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Detalle del pedido' })).toBeInTheDocument()
      expect(
        screen.queryByText('El detalle del pedido llega con su feature.'),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it.each(['/pedidos', '/pedidos/15'])(
    'denies STOCK access to %s with a 403 page',
    async (path) => {
      signInWith(['STOCK'])
      renderAt(path)

      expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Mis pedidos' })).not.toBeInTheDocument()
    },
  )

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

  it.each(['/pagar/15', '/pagar/15/resultado'])(
    'redirects %s to the login page without a session',
    async (path) => {
      const router = renderAt(path)

      expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/login')
    },
  )

  it.each(['CLIENT', 'ADMIN'] as const)(
    'renders the payment page for %s at /pagar/15 without the placeholder',
    async (role) => {
      signInWith([role])
      renderAt('/pagar/15')

      expect(await screen.findByRole('heading', { name: 'Pagar pedido #15' })).toBeInTheDocument()
      expect(screen.queryByText('El pago del pedido llega con su feature.')).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it.each(['CLIENT', 'ADMIN'] as const)(
    'renders the payment result page for %s at /pagar/15/resultado',
    async (role) => {
      signInWith([role])
      renderAt('/pagar/15/resultado')

      expect(await screen.findByRole('heading', { name: 'Resultado del pago' })).toBeInTheDocument()
      expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
      expect(screen.queryByText('El pago del pedido llega con su feature.')).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
    },
  )

  it.each([
    ['STOCK', '/pagar/15'],
    ['STOCK', '/pagar/15/resultado'],
    ['PEDIDOS', '/pagar/15'],
    ['PEDIDOS', '/pagar/15/resultado'],
  ] as const)('denies %s access to %s with a 403 page', async (role, path) => {
    signInWith([role])
    renderAt(path)

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
  })
})
