import type { Role } from '@/shared/stores/auth-store'
import { Badge, type BadgeVariant } from '@/shared/ui'

import { ROLE_LABELS } from '../model/format'

const ROLE_BADGE_VARIANTS: Record<Role, BadgeVariant> = {
  ADMIN: 'brand',
  STOCK: 'warning',
  PEDIDOS: 'info',
  CLIENT: 'neutral',
}

export interface RoleBadgesProps {
  roles: Role[]
}

export function RoleBadges({ roles }: RoleBadgesProps) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Roles del usuario">
      {roles.map((role) => (
        <li key={role}>
          <Badge variant={ROLE_BADGE_VARIANTS[role] ?? 'neutral'}>
            {ROLE_LABELS[role] ?? role}
          </Badge>
        </li>
      ))}
    </ul>
  )
}
