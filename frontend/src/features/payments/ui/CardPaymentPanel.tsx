import { CardPayment } from '@mercadopago/sdk-react'
import { CreditCard, Lock } from 'lucide-react'

import type { PagoResponse } from '@/shared/api'
import { Alert, Card } from '@/shared/ui'

import {
  resetMercadoPagoSdkInitForTests,
  useCardPaymentController,
} from '../model/use-card-payment-controller'

export { resetMercadoPagoSdkInitForTests }

export interface CardPaymentPanelProps {
  pedidoId: number
  monto: number
  onSuccess?: (pago: PagoResponse) => void
}

export function CardPaymentPanel({ pedidoId, monto, onSuccess }: CardPaymentPanelProps) {
  const controller = useCardPaymentController({ pedidoId, monto, onSuccess })

  if (!controller.publicKey) {
    return (
      <Alert variant="warning">
        El pago con tarjeta no está disponible: falta configurar la clave pública de MercadoPago
        (VITE_MERCADOPAGO_PUBLIC_KEY).
      </Alert>
    )
  }

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2 text-ink">
          <CreditCard className="size-4 text-brand-600" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold">Datos de tu tarjeta</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle">
          <Lock className="size-3.5" aria-hidden="true" />
          Pago cifrado con MercadoPago
        </span>
      </div>

      {!controller.brickReady ? (
        <p role="status" className="text-sm text-ink-muted">
          Cargando formulario de pago...
        </p>
      ) : null}

      {controller.isPending ? (
        <p role="status" className="text-sm font-medium text-ink">
          Procesando pago...
        </p>
      ) : null}

      {controller.apiError ? <Alert variant="error">{controller.apiError}</Alert> : null}

      {controller.brickError ? <Alert variant="error">{controller.brickError}</Alert> : null}

      {controller.isSandbox ? (
        <p className="rounded-lg border border-info-200 bg-info-50 px-3 py-2 text-xs text-info-800">
          Modo Sandbox: en tarjetas de prueba de MercadoPago, el resultado se define por el nombre
          del titular (por ejemplo, <span className="font-mono font-semibold">APRO</span> aprobado,{' '}
          <span className="font-mono font-semibold">CONT</span> pendiente o{' '}
          <span className="font-mono font-semibold">OTHE</span> rechazado).
        </p>
      ) : null}

      {controller.sdkReady ? (
        <div
          aria-busy={controller.isPending || undefined}
          className={controller.isPending ? 'pointer-events-none opacity-60' : undefined}
        >
          <CardPayment
            initialization={controller.initialization}
            locale="es-AR"
            onReady={controller.handleReady}
            onError={controller.handleError}
            onSubmit={controller.handleSubmit}
          />
        </div>
      ) : null}
    </Card>
  )
}
