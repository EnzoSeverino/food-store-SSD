import { ArrowLeft, Check } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { OrderHistoryTimeline, OrderStateActions } from '@/features/order-fsm'
import { PedidoDetailView, usePedidoDetail } from '@/features/order-visibility'
import { PaymentStatusSection, useSincronizarPago } from '@/features/payments'
import { errorMessageFor, toApiError, type EstadoPedidoCodigo } from '@/shared/api'
import { cn, parsePositiveIntId } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Alert, Card, PageContainer, Skeleton } from '@/shared/ui'

const PROGRESS_STEPS: ReadonlyArray<{ codigo: EstadoPedidoCodigo; label: string }> = [
  { codigo: 'PENDIENTE', label: 'Recibido' },
  { codigo: 'CONFIRMADO', label: 'Aceptado' },
  { codigo: 'EN_PREP', label: 'En cocina' },
  { codigo: 'EN_CAMINO', label: 'En reparto' },
  { codigo: 'ENTREGADO', label: 'Completado' },
]

function OrderProgressBar({ estado }: { estado: EstadoPedidoCodigo }) {
  if (estado === 'CANCELADO') {
    return (
      <Alert variant="error" className="mt-6">
        Este pedido fue cancelado.
      </Alert>
    )
  }

  const currentIndex = PROGRESS_STEPS.findIndex((step) => step.codigo === estado)
  if (currentIndex < 0) {
    return null
  }

  return (
    <Card padding="md" className="mt-6">
      <ol aria-label="Progreso del pedido" className="grid grid-cols-5 gap-1 sm:gap-2">
        {PROGRESS_STEPS.map((step, index) => {
          const isCompleted = index < currentIndex
          const isCurrent = index === currentIndex
          const hasNext = index < PROGRESS_STEPS.length - 1

          return (
            <li key={step.codigo} className="flex flex-col items-start gap-2">
              <div className="flex w-full items-center">
                <span
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full',
                    isCompleted
                      ? 'bg-success-600 text-white'
                      : isCurrent
                        ? 'border-2 border-brand-600 bg-brand-50'
                        : 'border-2 border-border bg-surface',
                  )}
                >
                  {isCompleted ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : isCurrent ? (
                    <span className="size-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                  ) : null}
                </span>
                {hasNext ? (
                  <div
                    aria-hidden="true"
                    className={cn('h-0.5 flex-1', isCompleted ? 'bg-success-600' : 'bg-border')}
                  />
                ) : null}
              </div>
              <span
                className={cn(
                  'text-[10px] leading-tight sm:text-xs',
                  isCurrent
                    ? 'font-semibold text-ink'
                    : isCompleted
                      ? 'text-ink-muted'
                      : 'text-ink-subtle',
                )}
              >
                {step.label}
              </span>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

function BackToOrdersLink() {
  return (
    <Link
      to="/pedidos"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Volver a mis pedidos
    </Link>
  )
}

export function PedidoDetallePage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const parsedId = parsePositiveIntId(pedidoId)
  const user = useAuthStore((state) => state.user)
  const { data, isLoading, isError, error } = usePedidoDetail(parsedId)
  const syncPago = useSincronizarPago()

  if (parsedId === null) {
    return (
      <PageContainer size="lg">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Detalle del pedido
        </h1>
        <Alert variant="error" className="mt-4">
          El número de pedido no es válido.
        </Alert>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </PageContainer>
    )
  }

  if (isLoading) {
    return (
      <PageContainer size="lg">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Detalle del pedido
        </h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            Cargando pedido...
          </p>
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </PageContainer>
    )
  }

  if (isError || !data) {
    const message = isError
      ? errorMessageFor(toApiError(error)).message
      : 'No pudimos cargar el pedido.'

    return (
      <PageContainer size="lg">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Detalle del pedido
        </h1>
        <Alert variant="error" className="mt-4">
          {message}
        </Alert>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </PageContainer>
    )
  }

  const isOwner = user !== null && user.id === data.cliente.id
  const canOwnerCancelPending = isOwner && data.estado_codigo === 'PENDIENTE'

  return (
    <PageContainer size="lg">
      <BackToOrdersLink />
      <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        Detalle del pedido
      </h1>
      <OrderProgressBar estado={data.estado_codigo} />
      <div className="mt-6">
        <PedidoDetailView detail={data} />
      </div>
      <div className="mt-6">
        <PaymentStatusSection
          pedido={data}
          pago={data.pago}
          onSync={() => syncPago.mutate(data.id)}
          isSyncing={syncPago.isPending}
        />
      </div>
      {canOwnerCancelPending ? (
        <div className="mt-6">
          <OrderStateActions
            pedidoId={data.id}
            estadoActual={data.estado_codigo}
            roles={user.roles}
            isOwner={isOwner}
            allowAdvance={false}
          />
        </div>
      ) : null}
      <div className="mt-8">
        <h3 className="mb-3 text-sm font-semibold text-ink">Historial de estados</h3>
        <OrderHistoryTimeline history={data.historial} />
      </div>
    </PageContainer>
  )
}
