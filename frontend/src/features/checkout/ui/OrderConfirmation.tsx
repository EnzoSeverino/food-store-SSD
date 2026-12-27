import { CheckCircle2, CreditCard, MapPin } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import type { EstadoPedidoCodigo, PedidoCreateResponse, PedidoDetailResponse } from '@/shared/api'
import { ESTADO_LABELS, formatAddress, formatPrice } from '@/shared/lib'
import { Badge, Button } from '@/shared/ui'

import { paymentMethodLabel } from '../model/use-checkout'

export { formatAddress as formatAddressSnapshot }

export interface OrderConfirmationProps {
  pedido: PedidoCreateResponse | PedidoDetailResponse
}

type OrderItem = PedidoCreateResponse['items'][number] | PedidoDetailResponse['items'][number]

function estadoLabel(estado: string): string {
  if (estado === 'PENDIENTE') {
    return 'PENDIENTE - Esperando pago'
  }

  return ESTADO_LABELS[estado as EstadoPedidoCodigo] ?? estado
}

function exclusionLabel(item: OrderItem): string | null {
  if ('exclusiones' in item) {
    return item.exclusiones.length > 0
      ? item.exclusiones.map((exclusion) => exclusion.nombre).join(', ')
      : null
  }

  return item.personalizacion.length > 0 ? item.personalizacion.join(', ') : null
}

export function OrderConfirmation({ pedido }: OrderConfirmationProps) {
  const navigate = useNavigate()
  const canGoToPayment =
    (pedido.forma_pago_codigo === 'MERCADOPAGO' || pedido.forma_pago_codigo === 'TARJETA') &&
    pedido.estado_codigo === 'PENDIENTE'

  const handleGoToPayment = () => {
    navigate(`/pagar/${pedido.id}`)
  }

  const handleViewDetail = () => {
    navigate(`/pedidos/${pedido.id}`)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-700"
        >
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-ink">Pedido confirmado</h2>
          <p className="mt-1 text-base font-medium tabular-nums text-ink">Pedido #{pedido.id}</p>
          <Badge
            variant={pedido.estado_codigo === 'PENDIENTE' ? 'warning' : 'info'}
            className="mt-2"
          >
            {estadoLabel(pedido.estado_codigo)}
          </Badge>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-ink">Productos</h3>
        <ul className="mt-3 space-y-3" aria-label="Items del pedido">
          {pedido.items.map((item, index) => {
            const exclusiones = exclusionLabel(item)

            return (
              <li
                key={`${item.producto_id}|${item.nombre_snapshot}|${index}`}
                className="rounded-xl border border-border bg-surface p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display font-semibold text-ink">{item.nombre_snapshot}</p>
                    <p className="mt-1 text-sm tabular-nums text-ink-muted">
                      Cantidad: {item.cantidad} × {formatPrice(item.precio_snapshot)}
                    </p>
                    {exclusiones ? (
                      <p className="mt-1 text-xs text-ink-muted">Exclusiones: {exclusiones}</p>
                    ) : null}
                    {item.nota ? (
                      <p className="mt-1 text-xs text-ink-muted">Nota: {item.nota}</p>
                    ) : null}
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-ink">
                    Subtotal: {formatPrice(item.subtotal)}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <dl className="space-y-2 rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd className="tabular-nums text-ink">{formatPrice(pedido.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Envío</dt>
          <dd className="tabular-nums text-ink">{formatPrice(pedido.costo_envio)}</dd>
        </div>
        <div className="flex justify-between border-t border-border pt-2 font-display text-base font-bold text-ink">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatPrice(pedido.total)}</dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-warm/50 p-4">
          <div
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface text-brand-700"
          >
            <MapPin className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Dirección de entrega</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {formatAddress(pedido.direccion_snapshot)}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4">
          <div
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-ink-muted"
          >
            <CreditCard className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Forma de pago</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {paymentMethodLabel(pedido.forma_pago_codigo)}
            </p>
            {pedido.notas ? (
              <p className="mt-1 text-xs text-ink-subtle">Notas: {pedido.notas}</p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        {canGoToPayment ? (
          <Button type="button" onClick={handleGoToPayment}>
            Ir a pagar
          </Button>
        ) : null}
        <Button type="button" variant="secondary" onClick={handleViewDetail}>
          Ver detalle del pedido
        </Button>
      </div>
    </div>
  )
}
