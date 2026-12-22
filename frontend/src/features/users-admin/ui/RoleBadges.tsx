import type { Role } from '@/shared/stores/auth-store'

import { ROLE_LABELS } from '../model/format'

export interface RoleBadgesProps {
  roles: Role[]
}

export function RoleBadges({ roles }: RoleBadgesProps) {
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Roles del usuario">
      {roles.map((role) => (
        <li
          key={role}
          className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700"
        >
          {ROLE_LABELS[role] ?? role}
        </li>
      ))}
    </ul>
  )
}
