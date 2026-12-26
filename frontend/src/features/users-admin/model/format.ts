import { formatDate } from '@/shared/lib'
import type { Role } from '@/shared/stores/auth-store'

export { formatDate as formatRegistrationDate }

export const ROLE_OPTIONS: Role[] = ['ADMIN', 'STOCK', 'PEDIDOS', 'CLIENT']

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  STOCK: 'Stock',
  PEDIDOS: 'Pedidos',
  CLIENT: 'Cliente',
}
