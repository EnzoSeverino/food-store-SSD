import { Link, useParams } from 'react-router-dom'

import { OrderHistoryTimeline, OrderStateActions } from '@/features/order-fsm'
import { PedidoDetailView, usePedidoDetail } from '@/features/order-visibility'
import { PaymentStatusSection } from '@/features/payments'
import { errorMessageFor, toApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Skeleton } from '@/shared/ui'

function parsePedidoId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) {
    return null
  }

  const parsed = Number(raw)

  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

function BackToOrdersLink() {
  return (
    <Link
      to="/pedidos"
      className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
    >
      ← Volver a mis pedidos
    </Link>
  )
}

export function PedidoDetallePage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const parsedId = parsePedidoId(pedidoId)
  const user = useAuthStore((state) => state.user)
  const { data, isLoading, isError, error } = usePedidoDetail(parsedId)

  if (parsedId === null) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Detalle del pedido</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          El número de pedido no es válido.
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  if (isLoading) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Detalle del pedido</h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-slate-600">
            Cargando pedido...
          </p>
          <Skeleton className="h-12 w-48" />
          <Skeleton className="h-24 w-full" />
        </div>
      </section>
    )
  }

  if (isError || !data) {
    const message = isError
      ? errorMessageFor(toApiError(error)).message
      : 'No pudimos cargar el pedido.'

    return (
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Detalle del pedido</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          {message}
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  const isOwner = user !== null && user.id === data.cliente.id
  const canOwnerCancelPending = isOwner && data.estado_codigo === 'PENDIENTE'

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <BackToOrdersLink />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">Detalle del pedido</h1>
      <div className="mt-6">
        <PedidoDetailView detail={data} />
      </div>
      <div className="mt-6">
        <PaymentStatusSection pedido={data} pago={data.pago} />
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
        <h3 className="mb-3 text-sm font-semibold text-slate-800">Historial de estados</h3>
        <OrderHistoryTimeline history={data.historial} />
      </div>
    </section>
  )
}
