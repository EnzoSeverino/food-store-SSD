import { Menu, ShoppingBag, UtensilsCrossed, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { shellVariantForRoles, type NavGroup, type ShellVariant } from '@/shared/config/navigation'
import { cn } from '@/shared/lib/cn'
import type { AuthUser } from '@/shared/stores/auth-store'
import { Badge, buttonVariants } from '@/shared/ui'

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
    return 'Administración'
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
      onClick={onOpenCart}
      className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <ShoppingBag className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <span>Carrito</span>{' '}
      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-white">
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
      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 md:hidden"
    >
      {sidebarOpen ? (
        <X className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Menu className="size-4 shrink-0" aria-hidden="true" />
      )}
      <span>Menú</span>
    </button>
  ) : null

  if (resolvedVariant === 'sidebar' && showSession) {
    return (
      <div
        data-shell-variant="sidebar"
        className="flex min-h-screen bg-canvas text-ink"
      >
        <SidebarNav
          variant="sidebar"
          groups={groups}
          open={sidebarOpen}
          homePath={homePath}
          onNavigate={() => onCloseSidebar?.()}
          onClose={() => onCloseSidebar?.()}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6">
            <div className="flex items-center gap-3">
              {mobileMenuButton}
              <span className="font-display text-base font-bold tracking-tight text-ink md:hidden">
                Food Store
              </span>
              <Badge variant="brand" className="hidden md:inline-flex">
                {getWorkspaceLabel(user)}
              </Badge>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {cartButton}
              <UserMenu
                user={user}
                onLogout={onLogout}
                onNavigate={() => onCloseSidebar?.()}
              />
            </div>
          </header>

          <main className="flex-1">{children}</main>
        </div>

        {showCart ? cartDrawer : null}
      </div>
    )
  }

  return (
    <div
      data-shell-variant="topbar"
      className="flex min-h-screen flex-col bg-canvas text-ink"
    >
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
          <Link
            to={homePath}
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <UtensilsCrossed className="size-4" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-ink">
              Food Store
            </span>
          </Link>

          {showSession ? (
            <>
              <div className="flex items-center gap-2 sm:gap-3 md:order-3">
                {cartButton}
                <UserMenu
                  user={user}
                  onLogout={onLogout}
                  onNavigate={() => onCloseSidebar?.()}
                />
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
            <nav aria-label="Navegación principal" className="flex items-center gap-2 sm:gap-3 text-sm">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-1.5 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                  )
                }
              >
                Catálogo
              </NavLink>
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 font-medium text-ink-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                Iniciar sesión
              </Link>
              <Link to="/register" className={buttonVariants('primary', 'sm')}>
                Crear cuenta
              </Link>
            </nav>
          )}
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {showCart ? cartDrawer : null}
    </div>
  )
}
