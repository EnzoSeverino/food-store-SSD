import { Link } from 'react-router-dom'

import type { PagoResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { buttonVariants } from '@/shared/ui'

import {
  canRetryPayment,
  formatPaymentDate,
  paymentStatusLabel,
} from '../model/payment-status'

export interface PaymentStatusSectionProps {
  pedido: {
    id: number
    estado_codigo: string
    forma_pago_codigo: string
  }
  pago: PagoResponse | null
  showAction?: boolean
}

export function PaymentStatusSection({
  pedido,
  pago,
  showAction = true,
}: PaymentStatusSectionProps) {
  const isPayable =
    pedido.estado_codigo === 'PENDIENTE' && pedido.forma_pago_codigo === 'MERCADOPAGO'
  const canPayNow = isPayable && (!pago || canRetryPayment(pago.mp_status))
  const actionLabel = pago ? 'Reintentar pago' : 'Pagar ahora'

  return (
    <section
      aria-label="Estado del pago"
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      <h3 className="text-sm font-semibold text-slate-800">Pago</h3>

      {pago ? (
        <dl className="mt-2 space-y-1 text-sm text-slate-800">
          <div className="flex justify-between gap-3">
            <dt>Estado</dt>
            <dd>{paymentStatusLabel(pago.mp_status)}</dd>
          </div>
          {pago.mp_status_detail ? (
            <div className="flex justify-between gap-3">
              <dt>Detalle</dt>
              <dd>{pago.mp_status_detail}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-3">
            <dt>Importe</dt>
            <dd>{formatPrice(pago.monto)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Última actualización</dt>
            <dd>
              <time dateTime={pago.updated_at}>{formatPaymentDate(pago.updated_at)}</time>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-slate-600">Todavía no hay intentos de pago.</p>
      )}

      {showAction && canPayNow ? (
        <div className="mt-3">
          <Link to={`/pagar/${pedido.id}`} className={buttonVariants('primary', 'sm')}>
            {actionLabel}
          </Link>
        </div>
      ) : null}
    </section>
  )
}
