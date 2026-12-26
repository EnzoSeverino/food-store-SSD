import { Link } from 'react-router-dom'

import type { EstadoPedidoCodigo, PagoResponse } from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { Button, buttonVariants } from '@/shared/ui'

import {
  canRetryPayment,
  formatPaymentDate,
  paymentResultKind,
  paymentStatusLabel,
} from '../model/payment-status'

export interface PaymentResultViewProps {
  pago: PagoResponse
  orderState?: string
  retryHref?: string
  onRetry?: () => void
  pollingTimedOut?: boolean
  isRefreshing?: boolean
  onRefresh?: () => void
}

const RESULT_TITLES = {
  success: 'Pago aprobado',
  failure: 'El pago no se pudo completar',
  pending: 'Pago pendiente de confirmación',
} as const

const RESULT_MESSAGES = {
  success: 'Tu pago fue aprobado correctamente.',
  failure: 'No pudimos procesar el pago. Podés intentarlo nuevamente.',
  pending: 'Estamos esperando la confirmación del pago. Esto puede demorar unos instantes.',
} as const

export function PaymentResultView({
  pago,
  orderState,
  retryHref,
  onRetry,
  pollingTimedOut = false,
  isRefreshing = false,
  onRefresh,
}: PaymentResultViewProps) {
  const kind = paymentResultKind(pago.mp_status)
  const title =
    kind === 'failure' && pago.mp_status === 'cancelled'
      ? 'Pago cancelado'
      : RESULT_TITLES[kind]
  const message = RESULT_MESSAGES[kind]
  const showRetry = canRetryPayment(pago.mp_status) && (Boolean(retryHref) || Boolean(onRetry))
  const stateLabel = orderState
    ? (ESTADO_LABELS[orderState as EstadoPedidoCodigo] ?? orderState)
    : null

  return (
    <section
      aria-live="polite"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <p className="mt-2 text-sm text-slate-700">{message}</p>

      <dl className="mt-4 space-y-1 text-sm text-slate-800">
        <div className="flex justify-between gap-3">
          <dt>Estado del pago</dt>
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
        {stateLabel ? (
          <div className="flex justify-between gap-3">
            <dt>Estado del pedido</dt>
            <dd>{stateLabel}</dd>
          </div>
        ) : null}
      </dl>

      {kind === 'pending' ? (
        pollingTimedOut ? (
          <div className="mt-4 space-y-3">
            <p role="status" className="text-sm text-amber-800">
              La confirmación está demorando más de lo habitual. Podés actualizar el estado manualmente.
            </p>
            {onRefresh ? (
              <Button type="button" variant="secondary" loading={isRefreshing} onClick={onRefresh}>
                Actualizar estado
              </Button>
            ) : null}
          </div>
        ) : (
          <p role="status" className="mt-4 text-sm text-slate-600">
            Actualizaremos el estado automáticamente.
          </p>
        )
      ) : null}

      {showRetry ? (
        <div className="mt-5">
          {retryHref ? (
            <Link to={retryHref} className={buttonVariants('primary')}>
              Reintentar pago
            </Link>
          ) : onRetry ? (
            <Button type="button" onClick={onRetry}>
              Reintentar pago
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
