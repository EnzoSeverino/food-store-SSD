import { lazy } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router-dom'

import { RequireAuth } from '@/app/guards/require-auth'
import { RequireRole } from '@/app/guards/require-role'
import { AppShellLayout } from '@/app/layouts/app-shell-layout'
import { RouteErrorFallback } from '@/app/providers/error-boundary'
import { HomePage } from '@/pages/home'
import { NotFoundPage } from '@/pages/not-found'
import { NAV_GROUPS, type NavItem } from '@/shared/config/navigation'

const ProductoDetallePage = lazy(() =>
  import('@/pages/producto-detalle').then((m) => ({ default: m.ProductoDetallePage })),
)
const LoginPage = lazy(() => import('@/pages/login').then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() =>
  import('@/pages/register').then((m) => ({ default: m.RegisterPage })),
)
const PerfilPage = lazy(() => import('@/pages/perfil').then((m) => ({ default: m.PerfilPage })))
const DireccionesPage = lazy(() =>
  import('@/pages/direcciones').then((m) => ({ default: m.DireccionesPage })),
)
const CarritoPage = lazy(() => import('@/pages/carrito').then((m) => ({ default: m.CarritoPage })))
const CheckoutPage = lazy(() =>
  import('@/pages/checkout').then((m) => ({ default: m.CheckoutPage })),
)
const PedidosPage = lazy(() => import('@/pages/pedidos').then((m) => ({ default: m.PedidosPage })))
const PedidoDetallePage = lazy(() =>
  import('@/pages/pedidos').then((m) => ({ default: m.PedidoDetallePage })),
)
const PagarPage = lazy(() => import('@/pages/pagar').then((m) => ({ default: m.PagarPage })))
const PagoResultadoPage = lazy(() =>
  import('@/pages/pagar').then((m) => ({ default: m.PagoResultadoPage })),
)
const CategoriasPage = lazy(() =>
  import('@/pages/categorias').then((m) => ({ default: m.CategoriasPage })),
)
const IngredientesPage = lazy(() =>
  import('@/pages/ingredientes').then((m) => ({ default: m.IngredientesPage })),
)
const GestionProductosPage = lazy(() =>
  import('@/pages/gestion-productos').then((m) => ({ default: m.GestionProductosPage })),
)
const GestionStockPage = lazy(() =>
  import('@/pages/gestion-stock').then((m) => ({ default: m.GestionStockPage })),
)
const GestionPedidosPage = lazy(() =>
  import('@/pages/gestion-pedidos').then((m) => ({ default: m.GestionPedidosPage })),
)
const AdminUsuariosPage = lazy(() =>
  import('@/pages/admin-usuarios').then((m) => ({ default: m.AdminUsuariosPage })),
)
const AdminMetricasPage = lazy(() =>
  import('@/pages/admin-metricas').then((m) => ({ default: m.AdminMetricasPage })),
)
const AdminConfiguracionPage = lazy(() =>
  import('@/pages/admin-configuracion').then((m) => ({ default: m.AdminConfiguracionPage })),
)

/**
 * `/perfil` and `/direcciones` are reachable by any authenticated user. `/perfil`
 * is exposed uniformly via UserMenu for all roles; `/direcciones` stays in the
 * CLIENT/ADMIN navigation group.
 */
const AUTHENTICATED_ONLY_PATHS = new Set(['/perfil', '/direcciones'])
const PUBLIC_NAV_PATHS = new Set(['/'])

function routeElement(item: NavItem): RouteObject['element'] {
  if (item.path === '/carrito') {
    return <CarritoPage />
  }
  if (item.path === '/gestion/categorias') {
    return <CategoriasPage />
  }
  if (item.path === '/gestion/ingredientes') {
    return <IngredientesPage />
  }
  if (item.path === '/gestion/productos') {
    return <GestionProductosPage />
  }
  if (item.path === '/gestion/stock') {
    return <GestionStockPage />
  }
  if (item.path === '/gestion/pedidos') {
    return <GestionPedidosPage />
  }
  if (item.path === '/pedidos') {
    return <PedidosPage />
  }
  if (item.path === '/admin/usuarios') {
    return <AdminUsuariosPage />
  }
  if (item.path === '/admin/metricas') {
    return <AdminMetricasPage />
  }
  if (item.path === '/admin/configuracion') {
    return <AdminConfiguracionPage />
  }

  throw new Error(`Unhandled navigation route path: ${item.path}`)
}

function managedRoute(item: NavItem): RouteObject {
  return {
    path: item.path,
    element: routeElement(item),
  }
}

function roleRouteGroups(): RouteObject[] {
  const groups = new Map<string, { roles: NavItem['roles']; routes: RouteObject[] }>()

  for (const item of NAV_GROUPS.flatMap((group) => group.items)) {
    if (AUTHENTICATED_ONLY_PATHS.has(item.path) || PUBLIC_NAV_PATHS.has(item.path)) {
      continue
    }

    const key = [...item.roles].sort().join('|')
    const entry = groups.get(key) ?? { roles: item.roles, routes: [] }

    entry.routes.push(managedRoute(item))
    groups.set(key, entry)
  }

  return [...groups.values()].map(({ roles, routes }) => ({
    element: <RequireRole roles={roles} />,
    children: routes,
  }))
}

export const routes: RouteObject[] = [
  {
    element: <AppShellLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/productos/:id', element: <ProductoDetallePage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: '/perfil', element: <PerfilPage /> },
          { path: '/direcciones', element: <DireccionesPage /> },
          {
            element: <RequireRole roles={['CLIENT', 'ADMIN']} />,
            children: [
              { path: '/checkout', element: <CheckoutPage /> },
              { path: '/pedidos/:pedidoId', element: <PedidoDetallePage /> },
              { path: '/pagar/:pedidoId', element: <PagarPage /> },
              { path: '/pagar/:pedidoId/resultado', element: <PagoResultadoPage /> },
            ],
          },
          ...roleRouteGroups(),
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export function createAppRouter() {
  return createBrowserRouter(routes)
}
