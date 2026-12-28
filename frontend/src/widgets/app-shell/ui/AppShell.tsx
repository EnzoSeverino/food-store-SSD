import { Menu, ShoppingCart, Store, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { shellVariantForRoles, type NavGroup, type ShellVariant } from '@/shared/config/navigation'
import { cn } from '@/shared/lib/cn'
import type { AuthUser } from '@/shared/stores/auth-store'
import { buttonVariants } from '@/shared/ui'

import { SidebarNav } from './SidebarNav'
import { UserMenu } from './UserMenu'

export interface AppShellProps {
  groups: NavGroup[]
  isAuthenticated: boolean
  user: AuthUser | null
  variant?: ShellVariant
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

function getWorkspaceLabel(user: AuthUser): string {
  if (user.roles.includes('ADMIN')) {
    return 'Admin'
  }
  return 'Operaciones'
}

export function AppShell({
  groups,
  isAuthenticated,
  user,
  variant,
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
  const resolvedVariant: ShellVariant =
    variant ?? (showSession ? shellVariantForRoles(user.roles) : 'topbar')

  const cartButton = showCart ? (
    <button
      type="button"
      aria-label={`Carrito ${cartItemCount}`}
      onClick={onOpenCart}
      className="relative inline-flex items-center justify-center rounded-lg p-2 text-ink transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ShoppingCart className="size-5" aria-hidden="true" />
      <span
        aria-hidden="true"
        className="absolute -top-0.5 -right-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 font-mono text-xs font-semibold tabular-nums text-white"
      >
        {cartItemCount}
      </span>
    </button>
  ) : null

  const mobileMenuButton = showSession ? (
    <button
      type="button"
      aria-expanded={sidebarOpen}
      aria-controls="app-shell-nav"
      onClick={onToggleSidebar}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface p-2 text-sm font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:px-2.5 sm:py-1.5 md:hidden"
    >
      {sidebarOpen ? (
        <X className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Menu className="size-4 shrink-0" aria-hidden="true" />
      )}
      <span className="sr-only sm:not-sr-only">Menú</span>
    </button>
  ) : null

  if (resolvedVariant === 'sidebar' && showSession) {
    return (
      <div data-shell-variant="sidebar" className="flex min-h-screen bg-canvas text-ink">
        <SidebarNav
          variant="sidebar"
          groups={groups}
          open={sidebarOpen}
          workspaceLabel={getWorkspaceLabel(user)}
          homePath={homePath}
          onNavigate={() => onCloseSidebar?.()}
          onClose={() => onCloseSidebar?.()}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 sm:gap-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              {mobileMenuButton}
              <span className="truncate font-display text-base font-semibold tracking-tight text-ink md:hidden">
                Food Store
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              {cartButton}
              <UserMenu user={user} onLogout={onLogout} onNavigate={() => onCloseSidebar?.()} />
            </div>
          </header>

          <main className="flex min-w-0 flex-1 flex-col">{children}</main>
        </div>

        {showCart ? cartDrawer : null}
      </div>
    )
  }

  return (
    <div data-shell-variant="topbar" className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 sm:px-6 md:py-0 lg:gap-x-6 lg:px-8">
          <Link
            to={homePath}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:gap-2.5 md:py-0"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Store className="size-4" aria-hidden="true" />
            </span>
            <span className="font-display text-base font-semibold tracking-tight text-ink sm:text-lg">
              Food Store
            </span>
          </Link>

          {showSession ? (
            <>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-3 md:order-3">
                {cartButton}
                <UserMenu user={user} onLogout={onLogout} onNavigate={() => onCloseSidebar?.()} />
                {mobileMenuButton}
              </div>

              <SidebarNav
                variant="topbar"
                groups={groups}
                open={sidebarOpen}
                onNavigate={() => onCloseSidebar?.()}
              />
            </>
          ) : (
            <nav
              aria-label="Navegación principal"
              className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-5 sm:text-sm"
            >
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-2 py-1.5 font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 md:rounded-none md:border-b-2 md:bg-transparent md:px-0 md:py-5',
                    isActive
                      ? 'bg-brand-50 text-brand-700 md:border-brand-600 md:text-brand-600'
                      : 'text-ink-muted hover:text-ink md:border-transparent',
                  )
                }
              >
                Catálogo
              </NavLink>
              <Link
                to="/login"
                className="rounded-lg px-2 py-1.5 font-medium whitespace-nowrap text-ink-muted transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                Iniciar sesión
              </Link>
              <Link
                to="/register"
                className={cn(
                  buttonVariants('primary', 'sm'),
                  'h-8 px-2.5 text-xs whitespace-nowrap sm:h-9 sm:px-3 sm:text-sm',
                )}
              >
                Crear cuenta
              </Link>
            </nav>
          )}
        </div>
      </header>

      <main className="flex min-w-0 flex-1 flex-col">{children}</main>

      {showCart ? cartDrawer : null}
    </div>
  )
}
