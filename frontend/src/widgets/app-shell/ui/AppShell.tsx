import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { CartDrawer, useCartItemCount } from '@/features/cart'
import {
  homePathForRoles,
  isItemVisible,
  navItemForPath,
  type NavGroup,
} from '@/shared/config/navigation'
import { useUiStore } from '@/shared/stores/ui-store'
import type { AuthUser } from '@/shared/stores/auth-store'

import { SidebarNav } from './SidebarNav'
import { UserMenu } from './UserMenu'

export interface AppShellProps {
  groups: NavGroup[]
  isAuthenticated: boolean
  user: AuthUser | null
  onLogout: () => void
  children: ReactNode
}

const anonLinks = [
  { label: 'Catálogo', to: '/' },
  { label: 'Iniciar sesión', to: '/login' },
  { label: 'Crear cuenta', to: '/register' },
]

export function AppShell({
  groups,
  isAuthenticated,
  user,
  onLogout,
  children,
}: AppShellProps) {
  const sidebarOpen = useUiStore((state) => state.sidebarOpen)
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen)
  const openCartDrawer = useUiStore((state) => state.openCartDrawer)
  const itemCount = useCartItemCount()
  const showSession = isAuthenticated && user !== null
  const cartNavItem = navItemForPath('/carrito')
  const showCart =
    showSession && user !== null && cartNavItem !== undefined && isItemVisible(cartNavItem, user.roles)
  const homePath = user ? homePathForRoles(user.roles) : '/'

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link to={homePath} className="text-lg font-semibold text-brand-700">
            Food Store
          </Link>

          {showSession ? (
            <div className="flex items-center gap-3">
              {showCart ? (
                <button
                  type="button"
                  onClick={openCartDrawer}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Carrito{' '}
                  <span
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white"
                  >
                    {itemCount}
                  </span>
                </button>
              ) : null}
              <UserMenu user={user} onLogout={onLogout} />
              <button
                type="button"
                aria-expanded={sidebarOpen}
                aria-controls="app-shell-nav"
                onClick={toggleSidebar}
                className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 md:hidden"
              >
                Menú
              </button>
            </div>
          ) : (
            <nav aria-label="Navegación principal" className="flex items-center gap-4 text-sm">
              {anonLinks.map((link) => (
                <Link key={link.to} to={link.to} className="text-slate-600 hover:text-brand-700">
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </header>

      {showSession ? (
        <SidebarNav
          groups={groups}
          open={sidebarOpen}
          onNavigate={() => setSidebarOpen(false)}
        />
      ) : null}

      <main className="flex-1">{children}</main>

      <CartDrawer />
    </div>
  )
}
