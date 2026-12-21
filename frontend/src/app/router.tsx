import { createBrowserRouter, type RouteObject } from 'react-router-dom'

import { RequireAuth } from '@/app/guards/require-auth'
import { RequireRole } from '@/app/guards/require-role'
import { AppShellLayout } from '@/app/layouts/app-shell-layout'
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
              {
                path: '/pedidos/:pedidoId',
                element: (
                  <PlaceholderPage
                    title="Detalle del pedido"
                    description="El detalle del pedido llega con su feature."
                  />
                ),
              },
              {
                path: '/pagar/:pedidoId',
                element: (
                  <PlaceholderPage
                    title="Pagar pedido"
                    description="El pago del pedido llega con su feature."
                  />
                ),
              },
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
