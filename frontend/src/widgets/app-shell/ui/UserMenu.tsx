import { LogOut, User } from 'lucide-react'
import { NavLink } from 'react-router-dom'

import { cn } from '@/shared/lib/cn'
import type { AuthUser } from '@/shared/stores/auth-store'

export interface UserMenuProps {
  user: AuthUser
  onLogout: () => void
  onNavigate?: () => void
}

function getInitial(name: string): string {
  const trimmed = name.trim()
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '?'
}

export function UserMenu({ user, onLogout, onNavigate }: UserMenuProps) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2 text-sm">
      <div className="flex items-center gap-2 pr-1">
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-brand-200 bg-surface-warm font-display text-xs font-semibold text-brand-700"
        >
          {getInitial(user.nombre)}
        </span>
        <span className="hidden max-w-28 truncate font-medium text-ink sm:inline">
          {user.nombre}
        </span>
      </div>

      <NavLink
        to="/perfil"
        onClick={onNavigate}
        className={({ isActive }) =>
          cn(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            isActive
              ? 'bg-brand-50 font-semibold text-brand-700'
              : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
          )
        }
      >
        <User className="size-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">Mi Perfil</span>
      </NavLink>

      <button
        type="button"
        onClick={onLogout}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-ink-muted transition-colors duration-150 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <LogOut className="size-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">Cerrar sesión</span>
      </button>
    </div>
  )
}
