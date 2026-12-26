import { createBrowserRouter, type RouteObject } from 'react-router-dom'

import { RequireAuth } from '@/app/guards/require-auth'
import { RequireRole } from '@/app/guards/require-role'
import { AppShellLayout } from '@/app/layouts/app-shell-layout'
import { RouteErrorFallback } from '@/app/providers/error-boundary'
import { AdminConfiguracionPage } from '@/pages/admin-configuracion'
import { AdminMetricasPage } from '@/pages/admin-metricas'
import { AdminUsuariosPage } from '@/pages/admin-usuarios'
import { CarritoPage } from '@/pages/carrito'
import { CategoriasPage } from '@/pages/categorias'
import { CheckoutPage } from '@/pages/checkout'
import { DireccionesPage } from '@/pages/direcciones'
import { GestionPedidosPage } from '@/pages/gestion-pedidos'
import { GestionProductosPage } from '@/pages/gestion-productos'
import { GestionStockPage } from '@/pages/gestion-stock'
import { IngredientesPage } from '@/pages/ingredientes'
import { HomePage } from '@/pages/home'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { PagoResultadoPage, PagarPage } from '@/pages/pagar'
import { PedidoDetallePage, PedidosPage } from '@/pages/pedidos'
import { PerfilPage } from '@/pages/perfil'
import { PlaceholderPage } from '@/pages/placeholder'
import { ProductoDetallePage } from '@/pages/producto-detalle'
import { RegisterPage } from '@/pages/register'
import { NAV_GROUPS, type NavItem } from '@/shared/config/navigation'

/**
 * `/perfil` and `/direcciones` are reachable by any authenticated user. The menu
 * shows them for CLIENT/ADMIN, but the route stays auth-only to avoid blocking a
 * legitimate authenticated user and to match the ownership model.
 */
const AUTHENTICATED_ONLY_PATHS = new Set(['/perfil', '/direcciones'])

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

  return (
    <PlaceholderPage
      title={item.label}
      description={`La sección ${item.label} llega con su feature.`}
    />
  )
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
    if (AUTHENTICATED_ONLY_PATHS.has(item.path)) {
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
