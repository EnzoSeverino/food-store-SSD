import { CreditCard, MapPin, User } from 'lucide-react'

import type { PedidoDetailResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { Card } from '@/shared/ui'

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
        <h2 className="font-display text-xl font-bold text-ink">Pedido #{detail.id}</h2>
        <PedidoEstadoBadge estado={detail.estado_codigo} />
        <time dateTime={detail.created_at} className="text-sm tabular-nums text-ink-muted">
          {formatOrderDate(detail.created_at)}
        </time>
      </div>

      {showClient ? (
        <Card as="section" padding="sm" className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted"
          >
            <User className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Cliente</h3>
            <p className="mt-1 text-sm font-medium text-ink">
              {clientName || detail.cliente.email}
            </p>
            <p className="text-sm text-ink-muted">{detail.cliente.email}</p>
          </div>
        </Card>
      ) : null}

      <section>
        <h3 className="text-sm font-semibold text-ink">Productos</h3>
        {detail.items.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">Este pedido no tiene productos.</p>
        ) : (
          <ul className="mt-3 space-y-3" aria-label="Items del pedido">
            {detail.items.map((item, index) => (
              <li
                key={`${item.producto_id}|${item.nombre_snapshot}|${index}`}
                className="rounded-xl border border-border bg-surface p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display font-semibold text-ink">{item.nombre_snapshot}</p>
                    <p className="mt-1 text-sm tabular-nums text-ink-muted">
                      Cantidad: {item.cantidad} × {formatPrice(item.precio_snapshot)}
                    </p>
                    {item.exclusiones.length > 0 ? (
                      <p className="mt-1 text-xs text-ink-muted">
                        Exclusiones:{' '}
                        {item.exclusiones.map((exclusion) => exclusion.nombre).join(', ')}
                      </p>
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
            ))}
          </ul>
        )}
      </section>

      <Card padding="sm">
        <dl className="space-y-2 text-sm text-ink-muted">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums text-ink">{formatPrice(detail.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Envío</dt>
            <dd className="tabular-nums text-ink">{formatPrice(detail.costo_envio)}</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2 font-display text-base font-bold text-ink">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatPrice(detail.total)}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card padding="sm" className="flex items-start gap-3 bg-surface-warm/50">
          <div
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-700"
          >
            <MapPin className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Dirección de entrega</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {formatAddressSnapshot(detail.direccion_snapshot)}
            </p>
          </div>
        </Card>
        <Card padding="sm" className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted"
          >
            <CreditCard className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Forma de pago</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {paymentMethodLabel(detail.forma_pago_codigo)}
            </p>
            {detail.notas ? (
              <p className="mt-1 text-xs text-ink-subtle">Notas: {detail.notas}</p>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  )
}
