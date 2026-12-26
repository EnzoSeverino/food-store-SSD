import { useId } from 'react'

import type { EstadoPedidoCodigo, PedidoEstadoResponse } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Button, Modal } from '@/shared/ui'

import { useOrderStateActionsController } from '../model/use-order-state-actions-controller'

export interface OrderStateActionsProps {
  pedidoId: number
  estadoActual: EstadoPedidoCodigo | string
  roles: readonly Role[]
  formaPagoCodigo?: string | null
  isOwner?: boolean
  allowAdvance?: boolean
  onSuccess?: (result: PedidoEstadoResponse) => void
}

export function OrderStateActions(props: OrderStateActionsProps) {
  const motiveId = useId()
  const controller = useOrderStateActionsController(props)

  if (!controller.advanceAction && !controller.cancelAllowed) {
    return null
  }

  return (
    <div className="flex flex-wrap gap-3">
      {controller.advanceAction ? (
        <Button type="button" onClick={controller.openAdvance}>
          {controller.advanceAction.label}
        </Button>
      ) : null}
      {controller.cancelAllowed ? (
        <Button type="button" variant="danger" onClick={controller.openCancel}>
          Cancelar pedido
        </Button>
      ) : null}

      <Modal
        isOpen={controller.modal === 'advance' && controller.advanceAction !== null}
        onClose={controller.closeModal}
        title={controller.advanceTitle}
      >
        <p className="text-sm text-slate-700">¿Confirmás el cambio de estado del pedido?</p>
        {controller.errorMessage ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {controller.errorMessage}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={controller.closeModal}
            disabled={controller.isPending}
          >
            Volver
          </Button>
          <Button
            type="button"
            onClick={() => void controller.handleAdvanceConfirm()}
            loading={controller.isPending}
            disabled={controller.isPending}
          >
            Confirmar
          </Button>
        </div>
      </Modal>

      <Modal isOpen={controller.modal === 'cancel'} onClose={controller.closeModal} title="Cancelar pedido">
        <div className="space-y-3">
          <label
            htmlFor={motiveId}
            className="block text-sm font-medium text-slate-800"
          >
            Motivo de cancelación
          </label>
          <textarea
            id={motiveId}
            value={controller.motivo}
            onChange={(event) => controller.setMotivo(event.target.value)}
            rows={3}
            disabled={controller.isPending}
            placeholder="Indicá el motivo de la cancelación"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          />
          {controller.errorMessage ? (
            <p role="alert" className="text-sm text-red-700">
              {controller.errorMessage}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={controller.closeModal}
              disabled={controller.isPending}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void controller.handleCancelConfirm()}
              disabled={!controller.motivo.trim() || controller.isPending}
              loading={controller.isPending}
            >
              Confirmar cancelación
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
