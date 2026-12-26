import { CardPayment } from '@mercadopago/sdk-react'

import type { PagoResponse } from '@/shared/api'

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
      <p
        role="alert"
        className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
      >
        El pago con tarjeta no está disponible: falta configurar la clave pública de
        MercadoPago (VITE_MERCADOPAGO_PUBLIC_KEY).
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {!controller.brickReady ? (
        <p role="status" className="text-sm text-slate-600">
          Cargando formulario de pago...
        </p>
      ) : null}

      {controller.isPending ? (
        <p role="status" className="text-sm text-slate-700">
          Procesando pago...
        </p>
      ) : null}

      {controller.apiError ? (
        <p role="alert" className="text-sm text-red-700">
          {controller.apiError}
        </p>
      ) : null}

      {controller.brickError ? (
        <p role="alert" className="text-sm text-red-700">
          {controller.brickError}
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
    </div>
  )
}
