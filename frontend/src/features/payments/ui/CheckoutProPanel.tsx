import { ExternalLink, ShieldCheck, Wallet } from 'lucide-react'
import { useState } from 'react'

import { errorMessageFor, toApiError } from '@/shared/api'
import { getMpPublicKey } from '@/shared/config/env'
import { formatPrice } from '@/shared/lib'
import { Alert, Button, Card } from '@/shared/ui'

import { useCrearPreferenciaPago } from '../model/use-payments'

export interface CheckoutProPanelProps {
  pedidoId: number
  monto: number
  onRedirect?: (url: string) => void
}

function defaultRedirect(url: string): void {
  window.location.assign(url)
}

export function CheckoutProPanel({
  pedidoId,
  monto,
  onRedirect = defaultRedirect,
}: CheckoutProPanelProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const mutation = useCrearPreferenciaPago()
  const isSandbox = Boolean(getMpPublicKey()?.startsWith('TEST-'))

  async function handleCheckoutPro() {
    setErrorMessage(null)
    try {
      const response = await mutation.mutateAsync(pedidoId)
      const targetUrl =
        isSandbox && response.sandbox_init_point ? response.sandbox_init_point : response.init_point
      onRedirect(targetUrl)
    } catch (error) {
      const mapped = errorMessageFor(toApiError(error))
      setErrorMessage(mapped.fields[0]?.message ?? mapped.message)
    }
  }

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2 text-ink">
          <Wallet className="size-4 text-brand-600" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold">MercadoPago Checkout Pro</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          Sitio oficial de MercadoPago
        </span>
      </div>

      <p className="text-sm text-ink-muted">
        Te vamos a redirigir a MercadoPago para completar el pago de{' '}
        <span className="font-semibold tabular-nums text-ink">{formatPrice(monto)}</span> usando tu
        saldo en cuenta, transferencia, QR o tarjeta. Al finalizar vas a volver automáticamente a tu
        pedido.
      </p>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="button" loading={mutation.isPending} onClick={() => void handleCheckoutPro()}>
          <span>Ir a MercadoPago</span>
          <ExternalLink className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  )
}
