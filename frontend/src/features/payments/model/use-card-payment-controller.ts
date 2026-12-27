import { initMercadoPago } from '@mercadopago/sdk-react'
import { useEffect, useMemo, useState } from 'react'

import { errorMessageFor, toApiError, type PagoResponse, type PaymentTypeId } from '@/shared/api'
import { getMpPublicKey } from '@/shared/config/env'

import { useCrearPago } from './use-payments'

export interface BrickFormData {
  token: string
  payment_method_id: string
  payment_type_id?: string
  installments: number
  issuer_id?: string
  payer?: {
    identification?: {
      type?: string
      number?: string
    }
  }
}

const VALID_PAYMENT_TYPES = new Set<PaymentTypeId>(['credit_card', 'debit_card', 'prepaid_card'])

function isValidPaymentTypeId(value: string | undefined): value is PaymentTypeId {
  return value !== undefined && VALID_PAYMENT_TYPES.has(value as PaymentTypeId)
}

export function validateBrickFormData(formData: BrickFormData): string | null {
  if (!formData.token?.trim()) {
    return 'No pudimos tokenizar tu tarjeta. Revisá el número, vencimiento y código de seguridad.'
  }
  if (!formData.payment_method_id?.trim()) {
    return 'No pudimos identificar el medio de pago de la tarjeta. Intentá nuevamente.'
  }
  if (!Number.isInteger(formData.installments) || formData.installments < 1) {
    return 'Seleccioná una cantidad de cuotas válida.'
  }
  const docNumber = formData.payer?.identification?.number?.trim()
  if (docNumber !== undefined && docNumber.length > 0 && !/^\d{6,15}$/.test(docNumber)) {
    return 'El número de documento debe contener solo dígitos (entre 6 y 15 caracteres).'
  }
  return null
}

function mapBrickErrorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const err = error as { type?: unknown; cause?: unknown }
    if (
      err.type === 'non_critical' ||
      err.cause === 'fields_validation_failed' ||
      err.cause === 'token_creation_failed'
    ) {
      return 'Revisá los datos ingresados de la tarjeta (número, vencimiento, código de seguridad y documento) e intentá de nuevo.'
    }
  }
  return 'No se pudo cargar el formulario de pago de MercadoPago.'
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
  const isSandbox = Boolean(publicKey?.startsWith('TEST-'))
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
    const validationError = validateBrickFormData(formData)
    if (validationError) {
      setApiError(validationError)
      return
    }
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
    isSandbox,
    sdkReady,
    brickReady,
    brickError,
    apiError,
    initialization,
    isPending: mutation.isPending,
    handleReady: () => {
      setBrickError(null)
      setBrickReady(true)
    },
    handleError: (error?: unknown) => setBrickError(mapBrickErrorMessage(error)),
    handleSubmit,
  }
}
