import type { PedidoDetailResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { formatAddressSnapshot, formatOrderDate, paymentMethodLabel } from '../model/format'
import { PedidoEstadoBadge } from './PedidoEstadoBadge'

export interface PedidoDetailViewProps {
  detail: PedidoDetailResponse
  showClient?: boolean
}

export function PedidoDetailView({ detail, showClient = false }: PedidoDetailViewProps) {
  const clientName = `${detail.cliente.nombre} ${detail.cliente.apellido}`.trim()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold text-slate-900">Pedido #{detail.id}</h2>
        <PedidoEstadoBadge estado={detail.estado_codigo} />
        <time dateTime={detail.created_at} className="text-sm text-slate-600">
          {formatOrderDate(detail.created_at)}
        </time>
      </div>

      {showClient ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Cliente</h3>
          <p className="mt-1 text-sm font-medium text-slate-900">
            {clientName || detail.cliente.email}
          </p>
          <p className="text-sm text-slate-600">{detail.cliente.email}</p>
        </section>
      ) : null}

      <section>
        <h3 className="text-sm font-semibold text-slate-800">Productos</h3>
        {detail.items.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Este pedido no tiene productos.</p>
        ) : (
          <ul className="mt-3 space-y-3" aria-label="Items del pedido">
            {detail.items.map((item, index) => (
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
                    {item.exclusiones.length > 0 ? (
                      <p className="mt-1 text-sm text-slate-600">
                        Exclusiones:{' '}
                        {item.exclusiones.map((exclusion) => exclusion.nombre).join(', ')}
                      </p>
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
            ))}
          </ul>
        )}
      </section>

      <dl className="space-y-1 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{formatPrice(detail.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Envío</dt>
          <dd>{formatPrice(detail.costo_envio)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
          <dt>Total</dt>
          <dd>{formatPrice(detail.total)}</dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Dirección de entrega</h3>
          <p className="mt-2 text-sm text-slate-700">
            {formatAddressSnapshot(detail.direccion_snapshot)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Forma de pago</h3>
          <p className="mt-2 text-sm text-slate-700">
            {paymentMethodLabel(detail.forma_pago_codigo)}
          </p>
          {detail.notas ? (
            <p className="mt-2 text-sm text-slate-600">Notas: {detail.notas}</p>
          ) : null}
        </div>
      </div>
    </div>
  )
}
