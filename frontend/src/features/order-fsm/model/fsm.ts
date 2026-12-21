import type { EstadoPedidoCodigo, HistorialEstadoPedido } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'

export const ESTADO_LABELS: Record<EstadoPedidoCodigo, string> = {
  PENDIENTE: 'Pendiente',
  CONFIRMADO: 'Confirmado',
  EN_PREP: 'En preparación',
  EN_CAMINO: 'En camino',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
}

export interface AdvanceAction {
  nuevoEstado: EstadoPedidoCodigo
  label: string
}

const MANAGEMENT_ROLES: readonly Role[] = ['PEDIDOS', 'ADMIN']

const ADVANCE_ACTIONS: Partial<Record<EstadoPedidoCodigo, AdvanceAction>> = {
  CONFIRMADO: { nuevoEstado: 'EN_PREP', label: 'Iniciar preparación' },
  EN_PREP: { nuevoEstado: 'EN_CAMINO', label: 'Marcar en camino' },
  EN_CAMINO: { nuevoEstado: 'ENTREGADO', label: 'Marcar entregado' },
}

function hasAnyRole(roles: readonly Role[] | undefined | null, allowed: readonly Role[]): boolean {
  const current = roles ?? []

  return allowed.some((role) => current.includes(role))
}

export function currentStateFromHistory(
  history: readonly HistorialEstadoPedido[] | null | undefined,
): EstadoPedidoCodigo {
  if (!history || history.length === 0) {
    return 'PENDIENTE'
  }

  return history[history.length - 1].estado_nuevo ?? 'PENDIENTE'
}

export function advanceActionFor(
  estado: EstadoPedidoCodigo | string,
  roles: readonly Role[] = [],
): AdvanceAction | null {
  if (!hasAnyRole(roles, MANAGEMENT_ROLES)) {
    return null
  }

  return ADVANCE_ACTIONS[estado as EstadoPedidoCodigo] ?? null
}

export function canCancel(estado: EstadoPedidoCodigo | string, roles: readonly Role[] = []): boolean {
  if (estado === 'PENDIENTE' || estado === 'CONFIRMADO') {
    return hasAnyRole(roles, MANAGEMENT_ROLES)
  }

  if (estado === 'EN_PREP') {
    return hasAnyRole(roles, ['ADMIN'])
  }

  return false
}

export function nextStatusOptions(
  estado: EstadoPedidoCodigo | string,
  roles: readonly Role[] = [],
): EstadoPedidoCodigo[] {
  const options: EstadoPedidoCodigo[] = []
  const action = advanceActionFor(estado, roles)

  if (action) {
    options.push(action.nuevoEstado)
  }

  if (canCancel(estado, roles)) {
    options.push('CANCELADO')
  }

  return options
}
