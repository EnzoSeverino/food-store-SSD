import { Badge } from '@/shared/ui'

export interface UserStatusBadgeProps {
  activo: boolean
}

export function UserStatusBadge({ activo }: UserStatusBadgeProps) {
  return (
    <Badge variant={activo ? 'success' : 'error'}>
      {activo ? 'Activo' : 'Inactivo'}
    </Badge>
  )
}
