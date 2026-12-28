import { lazy } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router-dom'

import { RequireAuth } from '@/app/guards/require-auth'
import { RequireRole } from '@/app/guards/require-role'
import { AuthRouteLayout } from '@/app/layouts/auth-layout'
import { AppShellLayout } from '@/app/layouts/app-shell-layout'
import { RouteErrorFallback } from '@/app/providers/error-boundary'
import { AdminConfiguracionPage } from '@/pages/admin-configuracion'
import { AdminUsuariosPage } from '@/pages/admin-usuarios'
import { CarritoPage } from '@/pages/carrito'
import { CategoriasPage } from '@/pages/categorias'
import { DireccionesPage } from '@/pages/direcciones'
import { GestionPedidosPage } from '@/pages/gestion-pedidos'
import { GestionProductosPage } from '@/pages/gestion-productos'
import { GestionStockPage } from '@/pages/gestion-stock'
import { HomePage } from '@/pages/home'
import { IngredientesPage } from '@/pages/ingredientes'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { PedidoDetallePage, PedidosPage } from '@/pages/pedidos'
import { PerfilPage } from '@/pages/perfil'
import { ProductoDetallePage } from '@/pages/producto-detalle'
import { RegisterPage } from '@/pages/register'
import { NAV_GROUPS, type NavItem } from '@/shared/config/navigation'

const CheckoutPage = lazy(() =>
  import('@/pages/checkout').then((m) => ({ default: m.CheckoutPage })),
)
const PagarPage = lazy(() => import('@/pages/pagar').then((m) => ({ default: m.PagarPage })))
const PagoResultadoPage = lazy(() =>
  import('@/pages/pagar').then((m) => ({ default: m.PagoResultadoPage })),
)
const AdminMetricasPage = lazy(() =>
  import('@/pages/admin-metricas').then((m) => ({ default: m.AdminMetricasPage })),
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
    element: <AuthRouteLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <AppShellLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/productos/:id', element: <ProductoDetallePage /> },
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
