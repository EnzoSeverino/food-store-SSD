import { CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { EstadoPedidoCodigo, PagoResponse } from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { Badge, Button, Card, buttonVariants, type BadgeVariant } from '@/shared/ui'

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

const RESULT_BADGE_VARIANT: Record<'success' | 'failure' | 'pending', BadgeVariant> = {
  success: 'success',
  failure: 'error',
  pending: 'warning',
}

function ResultIcon({ kind }: { kind: 'success' | 'failure' | 'pending' }) {
  if (kind === 'success') {
    return (
      <div
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-700"
      >
        <CheckCircle2 className="size-6" aria-hidden="true" />
      </div>
    )
  }
  if (kind === 'failure') {
    return (
      <div
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-danger-50 text-danger-700"
      >
        <XCircle className="size-6" aria-hidden="true" />
      </div>
    )
  }
  return (
    <div
      aria-hidden="true"
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-warning-50 text-warning-700"
    >
      <Clock className="size-6" aria-hidden="true" />
    </div>
  )
}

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
    <Card as="section" padding="lg" aria-live="polite" className="space-y-5">
      <div className="flex items-start gap-3.5">
        <ResultIcon kind={kind} />
        <div>
          <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
          <p className="mt-1 text-sm text-ink-muted">{message}</p>
        </div>
      </div>

      <dl className="space-y-2.5 border-t border-border pt-4 text-sm text-ink-muted">
        <div className="flex items-center justify-between gap-3">
          <dt>Estado del pago</dt>
          <dd>
            <Badge variant={RESULT_BADGE_VARIANT[kind]}>
              {paymentStatusLabel(pago.mp_status)}
            </Badge>
          </dd>
        </div>
        {pago.mp_status_detail ? (
          <div className="flex justify-between gap-3">
            <dt>Detalle</dt>
            <dd className="font-mono text-xs text-ink">{pago.mp_status_detail}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt>Importe</dt>
          <dd className="font-semibold tabular-nums text-ink">{formatPrice(pago.monto)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Última actualización</dt>
          <dd className="tabular-nums text-ink">
            <time dateTime={pago.updated_at}>{formatPaymentDate(pago.updated_at)}</time>
          </dd>
        </div>
        {stateLabel ? (
          <div className="flex justify-between gap-3">
            <dt>Estado del pedido</dt>
            <dd className="font-medium text-ink">{stateLabel}</dd>
          </div>
        ) : null}
      </dl>

      {kind === 'pending' ? (
        pollingTimedOut ? (
          <div className="space-y-3">
            <p
              role="status"
              className="rounded-lg border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-sm text-warning-800"
            >
              La confirmación está demorando más de lo habitual. Podés actualizar el estado
              manualmente.
            </p>
            {onRefresh ? (
              <Button type="button" variant="secondary" loading={isRefreshing} onClick={onRefresh}>
                <RefreshCw className="size-4" aria-hidden="true" />
                Actualizar estado
              </Button>
            ) : null}
          </div>
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
            <Clock className="size-4 shrink-0 text-warning-600" aria-hidden="true" />
            <span>Actualizaremos el estado automáticamente.</span>
          </p>
        )
      ) : null}

      {showRetry ? (
        <div className="pt-1">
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
    </Card>
  )
}
