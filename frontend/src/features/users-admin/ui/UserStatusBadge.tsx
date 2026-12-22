export interface UserStatusBadgeProps {
  activo: boolean
}

export function UserStatusBadge({ activo }: UserStatusBadgeProps) {
  return (
    <span
      className={
        activo
          ? 'inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-800'
          : 'inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-800'
      }
    >
      {activo ? 'Activo' : 'Inactivo'}
    </span>
  )
}
