import { useState } from 'react'

import {
  errorMessageFor,
  toApiError,
  type EstadoPedidoCodigo,
  type PedidoEstadoResponse,
} from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'

import { ESTADO_LABELS, advanceActionFor, canCancel } from './fsm'
import { useAvanzarEstado } from './use-order-fsm'

export type OrderStateModalKind = 'advance' | 'cancel' | null

function describeError(error: unknown): string {
  const mapped = errorMessageFor(toApiError(error))

  return mapped.fields[0]?.message ?? mapped.message
}

export interface UseOrderStateActionsControllerOptions {
  pedidoId: number
  estadoActual: EstadoPedidoCodigo | string
  roles: readonly Role[]
  formaPagoCodigo?: string | null
  isOwner?: boolean
  allowAdvance?: boolean
  onSuccess?: (result: PedidoEstadoResponse) => void
}

export function useOrderStateActionsController({
  pedidoId,
  estadoActual,
  roles,
  formaPagoCodigo,
  isOwner = false,
  allowAdvance = true,
  onSuccess,
}: UseOrderStateActionsControllerOptions) {
  const advanceAction = allowAdvance
    ? advanceActionFor(estadoActual, roles, formaPagoCodigo)
    : null
  const cancelAllowed = canCancel(estadoActual, roles, { isOwner })
  const mutation = useAvanzarEstado(pedidoId)
  const [modal, setModal] = useState<OrderStateModalKind>(null)
  const [motivo, setMotivo] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function closeModal() {
    if (mutation.isPending) {
      return
    }

    setModal(null)
    setErrorMessage(null)
    setMotivo('')
  }

  function openAdvance() {
    if (!advanceAction) {
      return
    }

    setErrorMessage(null)
    setModal('advance')
  }

  function openCancel() {
    if (!cancelAllowed) {
      return
    }

    setErrorMessage(null)
    setMotivo('')
    setModal('cancel')
  }

  async function handleAdvanceConfirm() {
    if (!advanceAction) {
      return
    }

    setErrorMessage(null)
    try {
      const result = await mutation.mutateAsync({ nuevo_estado: advanceAction.nuevoEstado })
      setModal(null)
      onSuccess?.(result)
    } catch (error) {
      setErrorMessage(describeError(error))
    }
  }

  async function handleCancelConfirm() {
    const trimmed = motivo.trim()

    if (!trimmed) {
      return
    }

    setErrorMessage(null)
    try {
      const result = await mutation.mutateAsync({ nuevo_estado: 'CANCELADO', motivo: trimmed })
      setModal(null)
      setMotivo('')
      onSuccess?.(result)
    } catch (error) {
      setErrorMessage(describeError(error))
    }
  }

  const advanceTitle = advanceAction
    ? `Confirmar cambio a ${ESTADO_LABELS[advanceAction.nuevoEstado]}`
    : 'Confirmar cambio'

  return {
    advanceAction,
    cancelAllowed,
    modal,
    motivo,
    setMotivo,
    errorMessage,
    isPending: mutation.isPending,
    advanceTitle,
    openAdvance,
    openCancel,
    closeModal,
    handleAdvanceConfirm,
    handleCancelConfirm,
  }
}
