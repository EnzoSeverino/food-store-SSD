import { initMercadoPago } from '@mercadopago/sdk-react'
import { useEffect, useMemo, useState } from 'react'

import {
  errorMessageFor,
  toApiError,
  type PagoResponse,
  type PaymentTypeId,
} from '@/shared/api'
import { getMpPublicKey } from '@/shared/config/env'

import { useCrearPago } from './use-payments'

export interface BrickFormData {
  token: string
  payment_method_id: string
  payment_type_id?: string
  installments: number
  issuer_id?: string
}

const VALID_PAYMENT_TYPES = new Set<PaymentTypeId>([
  'credit_card',
  'debit_card',
  'prepaid_card',
])

function isValidPaymentTypeId(value: string | undefined): value is PaymentTypeId {
  return value !== undefined && VALID_PAYMENT_TYPES.has(value as PaymentTypeId)
}

let initializedPublicKey: string | null = null

export function resetMercadoPagoSdkInitForTests(): void {
  initializedPublicKey = null
}

export interface UseCardPaymentControllerOptions {
  pedidoId: number
  monto: number
  onSuccess?: (pago: PagoResponse) => void
}

export function useCardPaymentController({
  pedidoId,
  monto,
  onSuccess,
}: UseCardPaymentControllerOptions) {
  const publicKey = useMemo(() => getMpPublicKey(), [])
  const [sdkReady, setSdkReady] = useState(() =>
    Boolean(publicKey && initializedPublicKey === publicKey),
  )
  const [brickReady, setBrickReady] = useState(false)
  const [brickError, setBrickError] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const mutation = useCrearPago()

  const initialization = useMemo(() => ({ amount: monto }), [monto])

  useEffect(() => {
    if (!publicKey) {
      setSdkReady(false)
      return
    }
    if (initializedPublicKey !== publicKey) {
      initMercadoPago(publicKey, { locale: 'es-AR' })
      initializedPublicKey = publicKey
    }
    setSdkReady(true)
  }, [publicKey])

  async function handleSubmit(formData: BrickFormData) {
    setApiError(null)
    try {
      const pago = await mutation.mutateAsync({
        pedido_id: pedidoId,
        card_token: formData.token,
        payment_method_id: formData.payment_method_id,
        ...(isValidPaymentTypeId(formData.payment_type_id)
          ? { payment_type_id: formData.payment_type_id }
          : {}),
        installments: formData.installments,
        ...(formData.issuer_id ? { issuer_id: formData.issuer_id } : {}),
      })
      onSuccess?.(pago)
    } catch (error) {
      const mapped = errorMessageFor(toApiError(error))
      setApiError(mapped.fields[0]?.message ?? mapped.message)
    }
  }

  return {
    publicKey,
    sdkReady,
    brickReady,
    brickError,
    apiError,
    initialization,
    isPending: mutation.isPending,
    handleReady: () => setBrickReady(true),
    handleError: () => setBrickError('No se pudo cargar el formulario de pago de MercadoPago.'),
    handleSubmit,
  }
}
