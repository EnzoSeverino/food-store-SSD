import {
  BarChart3,
  Boxes,
  ChefHat,
  FolderTree,
  LayoutGrid,
  MapPin,
  Package,
  ReceiptText,
  Salad,
  Settings,
  ShoppingCart,
  Store,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'

import type { NavGroup, ShellVariant } from '@/shared/config/navigation'
import { cn } from '@/shared/lib/cn'

export interface SidebarNavProps {
  groups: NavGroup[]
  open: boolean
  variant?: ShellVariant
  workspaceLabel?: string
  homePath?: string
  onNavigate?: () => void
  onClose?: () => void
}

const NAV_ICONS: Record<string, LucideIcon> = {
  catalogo: LayoutGrid,
  carrito: ShoppingCart,
  pedidos: ReceiptText,
  direcciones: MapPin,
  productos: Package,
  categorias: FolderTree,
  ingredientes: Salad,
  stock: Boxes,
  'panel-pedidos': ChefHat,
  usuarios: Users,
  metricas: BarChart3,
  configuracion: Settings,
}

export function SidebarNav({
  groups,
  open,
  variant = 'topbar',
  workspaceLabel = 'Operaciones',
  homePath = '/',
  onNavigate,
  onClose,
}: SidebarNavProps) {
  if (groups.length === 0) {
    return null
  }

  if (variant === 'topbar') {
    const items = groups.flatMap((group) => group.items)

    return (
      <nav
        id="app-shell-nav"
        aria-label="Navegación principal"
        className={cn(
          'order-3 w-full border-t border-border py-2 md:order-2 md:flex md:w-auto md:border-t-0 md:py-0',
          open ? 'block' : 'hidden',
        )}
      >
        <ul className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3 lg:gap-6">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.id]

            return (
              <li key={item.id}>
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 md:rounded-none md:border-b-2 md:bg-transparent md:px-0 md:py-5',
                      isActive
                        ? 'bg-brand-50 text-brand-700 md:border-brand-600 md:text-brand-600'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink md:border-transparent md:hover:bg-transparent',
                    )
                  }
                >
                  {Icon ? (
                    <Icon className="size-[18px] shrink-0 md:hidden lg:block" aria-hidden="true" />
                  ) : null}
                  <span>{item.label}</span>
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
    )
  }

  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="animate-fade-in fixed inset-0 z-30 bg-ink/40 md:hidden"
        />
      ) : null}

      <aside
        className={cn(
          'w-60 shrink-0 flex-col border-r border-border bg-surface p-4',
          open
            ? 'animate-drawer-left fixed inset-y-0 left-0 z-40 flex shadow-xl md:sticky md:top-0 md:h-screen md:animate-none md:shadow-none'
            : 'hidden md:sticky md:top-0 md:flex md:h-screen',
        )}
      >
        <div className="mb-5 flex items-center justify-between px-2 pt-1">
          <Link
            to={homePath}
            onClick={onNavigate}
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Store className="size-4" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="font-display text-base leading-tight font-semibold tracking-tight text-ink">
                Food Store
              </span>
              <span className="text-xs leading-tight text-ink-subtle">{workspaceLabel}</span>
            </span>
          </Link>

          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 md:hidden"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav
          id="app-shell-nav"
          aria-label="Navegación principal"
          className="flex-1 space-y-5 overflow-y-auto"
        >
          {groups.map((group) => (
            <div key={group.id}>
              <p
                id={`app-shell-nav-${group.id}`}
                className="px-3 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase"
              >
                {group.label}
              </p>
              <ul
                aria-labelledby={`app-shell-nav-${group.id}`}
                className="mt-1.5 flex flex-col gap-1"
              >
                {group.items.map((item) => {
                  const Icon = NAV_ICONS[item.id]

                  return (
                    <li key={item.id}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                            isActive
                              ? 'bg-brand-600 font-medium text-white'
                              : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                          )
                        }
                      >
                        {Icon ? <Icon className="size-[18px] shrink-0" aria-hidden="true" /> : null}
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
