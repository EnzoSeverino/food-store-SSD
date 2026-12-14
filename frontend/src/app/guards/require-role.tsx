import { Outlet } from 'react-router-dom'

import { ForbiddenPage } from '@/pages/forbidden'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'

export interface RequireRoleProps {
  roles: Role[]
}

export function RequireRole({ roles }: RequireRoleProps) {
  const userRoles = useAuthStore((state) => state.user?.roles)
  const allowed = userRoles?.some((role) => roles.includes(role)) ?? false

  if (!allowed) {
    // Rendered in place so the requested URL and the shell navigation survive.
    return <ForbiddenPage />
  }

  return <Outlet />
}
