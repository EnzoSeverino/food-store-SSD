import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { NavGroup } from '@/shared/config/navigation'
import type { AuthUser } from '@/shared/stores/auth-store'

import { SidebarNav } from './SidebarNav'
import { UserMenu } from './UserMenu'

export interface AppShellProps {
  groups: NavGroup[]
  isAuthenticated: boolean
  user: AuthUser | null
  homePath?: string
  sidebarOpen?: boolean
  onToggleSidebar?: () => void
  onCloseSidebar?: () => void
  showCart?: boolean
  cartItemCount?: number
  onOpenCart?: () => void
  cartDrawer?: ReactNode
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
  homePath = '/',
  sidebarOpen = false,
  onToggleSidebar,
  onCloseSidebar,
  showCart = false,
  cartItemCount = 0,
  onOpenCart,
  cartDrawer = null,
  onLogout,
  children,
}: AppShellProps) {
  const showSession = isAuthenticated && user !== null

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
                  onClick={onOpenCart}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Carrito{' '}
                  <span
                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white"
                  >
                    {cartItemCount}
                  </span>
                </button>
              ) : null}
              <UserMenu user={user} onLogout={onLogout} />
              <button
                type="button"
                aria-expanded={sidebarOpen}
                aria-controls="app-shell-nav"
                onClick={onToggleSidebar}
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
          onNavigate={() => onCloseSidebar?.()}
        />
      ) : null}

      <main className="flex-1">{children}</main>

      {showCart ? cartDrawer : null}
    </div>
  )
}
