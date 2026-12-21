import type { EstadoPedidoCodigo } from '@/shared/api'
import { ESTADO_LABELS } from '@/shared/lib/order-status'

export interface PedidoEstadoBadgeProps {
  estado: EstadoPedidoCodigo | string
}

export function PedidoEstadoBadge({ estado }: PedidoEstadoBadgeProps) {
  const label = ESTADO_LABELS[estado as EstadoPedidoCodigo] ?? estado

  return (
    <span className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
      {label}
    </span>
  )
}
