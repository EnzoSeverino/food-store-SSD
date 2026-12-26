import { ArrowRight, XCircle } from 'lucide-react'
import { useId } from 'react'

import type { EstadoPedidoCodigo, PedidoEstadoResponse } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Alert, Button, ConfirmDialog, Modal, Textarea } from '@/shared/ui'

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
          <span>{controller.advanceAction.label}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      ) : null}
      {controller.cancelAllowed ? (
        <Button type="button" variant="danger" onClick={controller.openCancel}>
          <XCircle className="size-4" aria-hidden="true" />
          <span>Cancelar pedido</span>
        </Button>
      ) : null}

      <ConfirmDialog
        isOpen={controller.modal === 'advance' && controller.advanceAction !== null}
        onClose={controller.closeModal}
        onConfirm={() => void controller.handleAdvanceConfirm()}
        title={controller.advanceTitle}
        description="¿Confirmás el cambio de estado del pedido?"
        confirmLabel="Confirmar"
        cancelLabel="Volver"
        variant="primary"
        isPending={controller.isPending}
        error={controller.errorMessage}
      />

      <Modal
        isOpen={controller.modal === 'cancel'}
        onClose={controller.closeModal}
        title="Cancelar pedido"
      >
        <div className="space-y-4">
          <Textarea
            id={motiveId}
            label="Motivo de cancelación"
            value={controller.motivo}
            onChange={(event) => controller.setMotivo(event.target.value)}
            rows={3}
            disabled={controller.isPending}
            placeholder="Indicá el motivo de la cancelación"
          />
          {controller.errorMessage ? (
            <Alert variant="error">{controller.errorMessage}</Alert>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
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
