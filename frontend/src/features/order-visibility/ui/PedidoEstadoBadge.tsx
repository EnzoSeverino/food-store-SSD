import type { EstadoPedidoCodigo } from '@/shared/api'
import { ESTADO_LABELS } from '@/shared/lib/order-status'
import { Badge, type BadgeVariant } from '@/shared/ui'

export interface PedidoEstadoBadgeProps {
  estado: EstadoPedidoCodigo | string
}

const ESTADO_BADGE_VARIANT: Record<EstadoPedidoCodigo, BadgeVariant> = {
  PENDIENTE: 'warning',
  CONFIRMADO: 'info',
  EN_PREP: 'brand',
  EN_CAMINO: 'accent',
  ENTREGADO: 'success',
  CANCELADO: 'error',
}

export function pedidoEstadoBadgeVariant(estado: EstadoPedidoCodigo | string): BadgeVariant {
  return ESTADO_BADGE_VARIANT[estado as EstadoPedidoCodigo] ?? 'neutral'
}

export function PedidoEstadoBadge({ estado }: PedidoEstadoBadgeProps) {
  const label = ESTADO_LABELS[estado as EstadoPedidoCodigo] ?? estado

  return (
    <Badge variant={pedidoEstadoBadgeVariant(estado)} className="px-3 py-1 font-semibold">
      {label}
    </Badge>
  )
}
