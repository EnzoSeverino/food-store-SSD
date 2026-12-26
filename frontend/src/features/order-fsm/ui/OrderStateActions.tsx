import { useId, useState } from 'react'

import {
  errorMessageFor,
  toApiError,
  type EstadoPedidoCodigo,
  type PedidoEstadoResponse,
} from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Button, Modal } from '@/shared/ui'

import { ESTADO_LABELS, advanceActionFor, canCancel } from '../model/fsm'
import { useAvanzarEstado } from '../model/use-order-fsm'

export interface OrderStateActionsProps {
  pedidoId: number
  estadoActual: EstadoPedidoCodigo | string
  roles: readonly Role[]
  formaPagoCodigo?: string | null
  isOwner?: boolean
  allowAdvance?: boolean
  onSuccess?: (result: PedidoEstadoResponse) => void
}

type ModalKind = 'advance' | 'cancel' | null

function describeError(error: unknown): string {
  const mapped = errorMessageFor(toApiError(error))

  return mapped.fields[0]?.message ?? mapped.message
}

export function OrderStateActions({
  pedidoId,
  estadoActual,
  roles,
  formaPagoCodigo,
  isOwner = false,
  allowAdvance = true,
  onSuccess,
}: OrderStateActionsProps) {
  const advanceAction = allowAdvance
    ? advanceActionFor(estadoActual, roles, formaPagoCodigo)
    : null
  const cancelAllowed = canCancel(estadoActual, roles, { isOwner })
  const mutation = useAvanzarEstado(pedidoId)
  const motiveId = useId()
  const [modal, setModal] = useState<ModalKind>(null)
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

  if (!advanceAction && !cancelAllowed) {
    return null
  }

  const advanceTitle = advanceAction
    ? `Confirmar cambio a ${ESTADO_LABELS[advanceAction.nuevoEstado]}`
    : 'Confirmar cambio'

  return (
    <div className="flex flex-wrap gap-3">
      {advanceAction ? (
        <Button type="button" onClick={openAdvance}>
          {advanceAction.label}
        </Button>
      ) : null}
      {cancelAllowed ? (
        <Button type="button" variant="danger" onClick={openCancel}>
          Cancelar pedido
        </Button>
      ) : null}

      <Modal
        isOpen={modal === 'advance' && advanceAction !== null}
        onClose={closeModal}
        title={advanceTitle}
      >
        <p className="text-sm text-slate-700">¿Confirmás el cambio de estado del pedido?</p>
        {errorMessage ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {errorMessage}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={closeModal}
            disabled={mutation.isPending}
          >
            Volver
          </Button>
          <Button
            type="button"
            onClick={() => void handleAdvanceConfirm()}
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            Confirmar
          </Button>
        </div>
      </Modal>

      <Modal isOpen={modal === 'cancel'} onClose={closeModal} title="Cancelar pedido">
        <div className="space-y-3">
          <label
            htmlFor={motiveId}
            className="block text-sm font-medium text-slate-800"
          >
            Motivo de cancelación
          </label>
          <textarea
            id={motiveId}
            value={motivo}
            onChange={(event) => setMotivo(event.target.value)}
            rows={3}
            disabled={mutation.isPending}
            placeholder="Indicá el motivo de la cancelación"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          />
          {errorMessage ? (
            <p role="alert" className="text-sm text-red-700">
              {errorMessage}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={closeModal}
              disabled={mutation.isPending}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void handleCancelConfirm()}
              disabled={!motivo.trim() || mutation.isPending}
              loading={mutation.isPending}
            >
              Confirmar cancelación
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
