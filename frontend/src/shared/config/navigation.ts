import type { Role } from '@/shared/stores/auth-store'

export type ShellVariant = 'topbar' | 'sidebar'

export interface NavItem {
  id: string
  label: string
  path: string
  roles: Role[]
}

export interface NavGroup {
  id: string
  label: string
  items: NavItem[]
}

const CLIENT_ROLES: Role[] = ['CLIENT', 'ADMIN']
const STOCK_ROLES: Role[] = ['STOCK', 'ADMIN']
const PEDIDOS_ROLES: Role[] = ['PEDIDOS', 'ADMIN']
const ADMIN_ROLES: Role[] = ['ADMIN']

/**
 * Single source of truth for the shell menu, the role routes and the guards.
 * ADMIN is listed explicitly on every role route; there is no implicit wildcard.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'cliente',
    label: 'Cliente',
    items: [
      { id: 'catalogo', label: 'Catálogo', path: '/', roles: CLIENT_ROLES },
      { id: 'carrito', label: 'Mi Carrito', path: '/carrito', roles: CLIENT_ROLES },
      { id: 'pedidos', label: 'Mis Pedidos', path: '/pedidos', roles: CLIENT_ROLES },
      { id: 'direcciones', label: 'Mis Direcciones', path: '/direcciones', roles: CLIENT_ROLES },
    ],
  },
  {
    id: 'gestion',
    label: 'Gestión',
    items: [
      { id: 'productos', label: 'Productos', path: '/gestion/productos', roles: STOCK_ROLES },
      {
        id: 'categorias',
        label: 'Categorías',
        path: '/gestion/categorias',
        roles: STOCK_ROLES,
      },
      {
        id: 'ingredientes',
        label: 'Ingredientes',
        path: '/gestion/ingredientes',
        roles: STOCK_ROLES,
      },
      { id: 'stock', label: 'Stock', path: '/gestion/stock', roles: STOCK_ROLES },
      {
        id: 'panel-pedidos',
        label: 'Panel de Pedidos',
        path: '/gestion/pedidos',
        roles: PEDIDOS_ROLES,
      },
    ],
  },
  {
    id: 'administracion',
    label: 'Administración',
    items: [
      { id: 'usuarios', label: 'Usuarios', path: '/admin/usuarios', roles: ADMIN_ROLES },
      { id: 'metricas', label: 'Métricas', path: '/admin/metricas', roles: ADMIN_ROLES },
      {
        id: 'configuracion',
        label: 'Configuración',
        path: '/admin/configuracion',
        roles: ADMIN_ROLES,
      },
    ],
  },
]

const HOME_PRIORITY: Array<{ role: Role; path: string }> = [
  { role: 'ADMIN', path: '/admin/metricas' },
  { role: 'STOCK', path: '/gestion/productos' },
  { role: 'PEDIDOS', path: '/gestion/pedidos' },
  { role: 'CLIENT', path: '/' },
]

const SIDEBAR_ROLES: Role[] = ['STOCK', 'PEDIDOS', 'ADMIN']

export function shellVariantForRoles(roles: Role[]): ShellVariant {
  return roles.some((role) => SIDEBAR_ROLES.includes(role)) ? 'sidebar' : 'topbar'
}

export function homePathForRoles(roles: Role[]): string {
  const match = HOME_PRIORITY.find((entry) => roles.includes(entry.role))

  return match?.path ?? '/'
}

export function isItemVisible(item: NavItem, roles: Role[]): boolean {
  return item.roles.some((role) => roles.includes(role))
}

export function navGroupsForRoles(roles: Role[]): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isItemVisible(item, roles)),
  })).filter((group) => group.items.length > 0)
}

export function navItemForPath(path: string): NavItem | undefined {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((entry) => entry.path === path)

    if (item) {
      return item
    }
  }

  return undefined
}
