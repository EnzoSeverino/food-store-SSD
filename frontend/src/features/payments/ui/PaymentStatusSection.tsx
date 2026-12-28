import { Link } from 'react-router-dom'

import type { PagoResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { Badge, Button, Card, buttonVariants, type BadgeVariant } from '@/shared/ui'

import {
  canRetryPayment,
  formatPaymentDate,
  isActivePaymentStatus,
  paymentResultKind,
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
  onSync?: () => void
  isSyncing?: boolean
}

const BADGE_VARIANT: Record<'success' | 'failure' | 'pending', BadgeVariant> = {
  success: 'success',
  failure: 'error',
  pending: 'warning',
}

export function PaymentStatusSection({
  pedido,
  pago,
  showAction = true,
  onSync,
  isSyncing = false,
}: PaymentStatusSectionProps) {
  const isPayable =
    pedido.estado_codigo === 'PENDIENTE' &&
    (pedido.forma_pago_codigo === 'MERCADOPAGO' || pedido.forma_pago_codigo === 'TARJETA')
  const isCheckoutProPending =
    pedido.forma_pago_codigo === 'MERCADOPAGO' && pago?.mp_status_detail === 'checkout_pro_pending'
  const canPayNow = isPayable && (!pago || isCheckoutProPending || canRetryPayment(pago.mp_status))
  const canSyncNow = Boolean(
    onSync && pedido.estado_codigo === 'PENDIENTE' && pago && isActivePaymentStatus(pago.mp_status),
  )
  const actionLabel = pago && !isCheckoutProPending ? 'Reintentar pago' : 'Pagar ahora'

  return (
    <Card as="section" padding="sm" aria-label="Estado del pago">
      <h3 className="text-sm font-semibold text-ink">Pago</h3>

      {pago ? (
        <dl className="mt-2.5 space-y-2 text-sm text-ink-muted">
          <div className="flex items-center justify-between gap-3">
            <dt>Estado</dt>
            <dd>
              <Badge variant={BADGE_VARIANT[paymentResultKind(pago.mp_status)]}>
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
            <dd className="font-medium tabular-nums text-ink">{formatPrice(pago.monto)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Última actualización</dt>
            <dd className="tabular-nums text-ink">
              <time dateTime={pago.updated_at}>{formatPaymentDate(pago.updated_at)}</time>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Todavía no hay intentos de pago.</p>
      )}

      {(showAction && canPayNow) || canSyncNow ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {showAction && canPayNow ? (
            <Link to={`/pagar/${pedido.id}`} className={buttonVariants('primary', 'sm')}>
              {actionLabel}
            </Link>
          ) : null}
          {canSyncNow ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={isSyncing}
              onClick={onSync}
            >
              Actualizar estado
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  )
}
