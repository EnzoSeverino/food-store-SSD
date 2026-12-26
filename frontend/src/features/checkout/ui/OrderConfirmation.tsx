import { useNavigate } from 'react-router-dom'

import type {
  DireccionSnapshot,
  EstadoPedidoCodigo,
  PedidoCreateResponse,
  PedidoDetailResponse,
} from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { usePaymentStore } from '@/shared/stores/payment-store'
import { Button } from '@/shared/ui'

import { paymentMethodLabel } from '../model/use-checkout'

export interface OrderConfirmationProps {
  pedido: PedidoCreateResponse | PedidoDetailResponse
}

type OrderItem =
  | PedidoCreateResponse['items'][number]
  | PedidoDetailResponse['items'][number]

export function formatAddressSnapshot(snapshot: DireccionSnapshot): string {
  const extra = snapshot.piso_departamento ? `, ${snapshot.piso_departamento}` : ''

  return `${snapshot.calle} ${snapshot.numero}${extra}, ${snapshot.ciudad} (${snapshot.codigo_postal})`
}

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
    pedido.forma_pago_codigo === 'MERCADOPAGO' && pedido.estado_codigo === 'PENDIENTE'

  const handleGoToPayment = () => {
    usePaymentStore.getState().startCheckout(pedido.id)
    navigate(`/pagar/${pedido.id}`)
  }

  const handleViewDetail = () => {
    navigate(`/pedidos/${pedido.id}`)
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Pedido confirmado</h2>
        <p className="mt-2 text-base font-medium text-slate-900">Pedido #{pedido.id}</p>
        <p className="mt-2 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          {estadoLabel(pedido.estado_codigo)}
        </p>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-slate-800">Productos</h3>
        <ul className="mt-3 space-y-3" aria-label="Items del pedido">
          {pedido.items.map((item, index) => {
            const exclusiones = exclusionLabel(item)

            return (
              <li
                key={`${item.producto_id}|${item.nombre_snapshot}|${index}`}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{item.nombre_snapshot}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Cantidad: {item.cantidad} × {formatPrice(item.precio_snapshot)}
                    </p>
                    {exclusiones ? (
                      <p className="mt-1 text-sm text-slate-600">Exclusiones: {exclusiones}</p>
                    ) : null}
                    {item.nota ? (
                      <p className="mt-1 text-sm text-slate-600">Nota: {item.nota}</p>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-slate-900">
                    Subtotal: {formatPrice(item.subtotal)}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <dl className="space-y-1 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{formatPrice(pedido.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Envío</dt>
          <dd>{formatPrice(pedido.costo_envio)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
          <dt>Total</dt>
          <dd>{formatPrice(pedido.total)}</dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Dirección de entrega</h3>
          <p className="mt-2 text-sm text-slate-700">
            {formatAddressSnapshot(pedido.direccion_snapshot)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Forma de pago</h3>
          <p className="mt-2 text-sm text-slate-700">
            {paymentMethodLabel(pedido.forma_pago_codigo)}
          </p>
          {pedido.notas ? <p className="mt-2 text-sm text-slate-600">Notas: {pedido.notas}</p> : null}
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
