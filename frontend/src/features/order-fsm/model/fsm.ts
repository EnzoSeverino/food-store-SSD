import type { EstadoPedidoCodigo, HistorialEstadoPedido } from '@/shared/api'
import { ESTADO_LABELS } from '@/shared/lib/order-status'
import type { Role } from '@/shared/stores/auth-store'

export { ESTADO_LABELS }

export interface AdvanceAction {
  nuevoEstado: EstadoPedidoCodigo
  label: string
}

export interface CanCancelOptions {
  isOwner?: boolean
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
  formaPagoCodigo?: string | null,
): AdvanceAction | null {
  if (!hasAnyRole(roles, MANAGEMENT_ROLES)) {
    return null
  }

  if (estado === 'PENDIENTE') {
    if (formaPagoCodigo && formaPagoCodigo !== 'MERCADOPAGO' && formaPagoCodigo !== 'TARJETA') {
      return { nuevoEstado: 'CONFIRMADO', label: 'Confirmar pedido' }
    }
    return null
  }

  return ADVANCE_ACTIONS[estado as EstadoPedidoCodigo] ?? null
}

export function canCancel(
  estado: EstadoPedidoCodigo | string,
  roles: readonly Role[] = [],
  options?: CanCancelOptions,
): boolean {
  if (estado === 'PENDIENTE') {
    if (hasAnyRole(roles, MANAGEMENT_ROLES)) {
      return true
    }
    return Boolean(options?.isOwner && hasAnyRole(roles, ['CLIENT']))
  }

  if (estado === 'CONFIRMADO') {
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
  formaPagoCodigo?: string | null,
  options?: CanCancelOptions,
): EstadoPedidoCodigo[] {
  const optionsList: EstadoPedidoCodigo[] = []
  const action = advanceActionFor(estado, roles, formaPagoCodigo)

  if (action) {
    optionsList.push(action.nuevoEstado)
  }

  if (canCancel(estado, roles, options)) {
    optionsList.push('CANCELADO')
  }

  return optionsList
}
