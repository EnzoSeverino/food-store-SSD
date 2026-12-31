import { X } from 'lucide-react'
import type { RefObject } from 'react'

import { OrderHistoryTimeline, OrderStateActions } from '@/features/order-fsm'
import { PedidoDetailView } from '@/features/order-visibility'
import { PaymentStatusSection } from '@/features/payments'
import { errorMessageFor, toApiError, type PedidoDetailResponse } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Alert, Button, Card, Skeleton } from '@/shared/ui'

export interface SelectedOrderPanelProps {
  sectionRef: RefObject<HTMLElement | null>
  pedidoId: number
  roles: readonly Role[]
  isLoading: boolean
  isError: boolean
  error: unknown
  detail: PedidoDetailResponse | undefined
  isSyncingPago: boolean
  onSyncPago: (pedidoId: number) => void
  onClose: () => void
}

export function SelectedOrderPanel({
  sectionRef,
  pedidoId,
  roles,
  isLoading,
  isError,
  error,
  detail,
  isSyncingPago,
  onSyncPago,
  onClose,
}: SelectedOrderPanelProps) {
  return (
    <section ref={sectionRef} aria-label="Detalle del pedido seleccionado" className="mt-8">
      <Card padding="md" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            Detalle del pedido seleccionado
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
            Cerrar detalle
          </Button>
        </div>

        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando pedido...
            </p>
            <Skeleton className="h-12 w-48 rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <Alert variant="error">{errorMessageFor(toApiError(error)).message}</Alert>
        ) : null}

        {!isLoading && !isError && detail ? (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <PedidoDetailView detail={detail} showClient />
            </div>

            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                <h3 className="mb-3 font-display text-sm font-semibold text-ink">
                  Acciones de estado
                </h3>
                <OrderStateActions
                  pedidoId={pedidoId}
                  estadoActual={detail.estado_codigo}
                  formaPagoCodigo={detail.forma_pago_codigo}
                  roles={roles}
                />
              </div>

              <PaymentStatusSection
                pedido={detail}
                pago={detail.pago}
                showAction={false}
                onSync={() => onSyncPago(detail.id)}
                isSyncing={isSyncingPago}
              />

              <div>
                <h3 className="mb-3 font-display text-sm font-semibold text-ink">
                  Historial de estados
                </h3>
                <OrderHistoryTimeline history={detail.historial} />
              </div>
            </div>
          </div>
        ) : null}
      </Card>
    </section>
  )
}
