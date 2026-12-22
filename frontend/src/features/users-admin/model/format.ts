import type { Role } from '@/shared/stores/auth-store'

export const ROLE_OPTIONS: Role[] = ['ADMIN', 'STOCK', 'PEDIDOS', 'CLIENT']

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  STOCK: 'Stock',
  PEDIDOS: 'Pedidos',
  CLIENT: 'Cliente',
}

export function formatRegistrationDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleDateString('es-AR', { dateStyle: 'short' })
}
