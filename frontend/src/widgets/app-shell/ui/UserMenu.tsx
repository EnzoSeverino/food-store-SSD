import type { AuthUser } from '@/shared/stores/auth-store'

export interface UserMenuProps {
  user: AuthUser
  onLogout: () => void
}

export function UserMenu({ user, onLogout }: UserMenuProps) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="font-medium text-slate-700">{user.nombre}</span>
      <button
        type="button"
        onClick={onLogout}
        className="rounded px-2 py-1 text-slate-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        Cerrar sesión
      </button>
    </div>
  )
}
