import { formatDate } from '@/shared/lib'
import type { Role } from '@/shared/stores/auth-store'

export { formatDate as formatRegistrationDate }

export const ROLE_OPTIONS: Role[] = ['ADMIN', 'PEDIDOS', 'STOCK', 'CLIENT']

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  PEDIDOS: 'Pedidos',
  STOCK: 'Stock',
  CLIENT: 'Cliente',
}

export function sortRoles(roles: readonly Role[]): Role[] {
  return [...roles].sort((a, b) => {
    const indexA = ROLE_OPTIONS.indexOf(a)
    const indexB = ROLE_OPTIONS.indexOf(b)
    const rankA = indexA === -1 ? Number.MAX_SAFE_INTEGER : indexA
    const rankB = indexB === -1 ? Number.MAX_SAFE_INTEGER : indexB
    return rankA - rankB
  })
}
