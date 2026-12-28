import { ArrowLeft } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import { CardPaymentPanel, CheckoutProPanel, isActivePaymentStatus } from '@/features/payments'
import { errorMessageFor, toApiError } from '@/shared/api'
import { formatPrice, parsePositiveIntId } from '@/shared/lib'
import { Alert, Card, PageContainer, Skeleton } from '@/shared/ui'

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

export function PagarPage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const parsedId = parsePositiveIntId(pedidoId)
  const navigate = useNavigate()
  const { data, isLoading, isError, error } = usePedidoDetail(parsedId)

  if (parsedId === null) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pagar pedido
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
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pagar pedido
        </h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            Cargando pedido...
          </p>
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </PageContainer>
    )
  }

  if (isError || !data) {
    const message = isError
      ? errorMessageFor(toApiError(error)).message
      : 'No pudimos cargar el pedido.'

    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pagar pedido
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

  if (data.estado_codigo !== 'PENDIENTE') {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pagar pedido #{data.id}
        </h1>
        <Alert variant="info" className="mt-4">
          Este pedido ya no está pendiente de pago, por lo que no se puede pagar.
        </Alert>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </PageContainer>
    )
  }

  const isOnlineMethod =
    data.forma_pago_codigo === 'MERCADOPAGO' || data.forma_pago_codigo === 'TARJETA'

  if (!isOnlineMethod) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Pagar pedido #{data.id}
        </h1>
        <Alert variant="info" className="mt-4">
          Este pedido no requiere pago online.
        </Alert>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </PageContainer>
    )
  }

  const isCheckoutProPending =
    data.forma_pago_codigo === 'MERCADOPAGO' &&
    data.pago?.mp_status_detail === 'checkout_pro_pending'

  if (data.pago && isActivePaymentStatus(data.pago.mp_status) && !isCheckoutProPending) {
    return <Navigate to={`/pagar/${data.id}/resultado`} replace />
  }

  return (
    <PageContainer size="md">
      <BackToOrdersLink />
      <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        Pagar pedido #{data.id}
      </h1>

      <Card
        padding="sm"
        className="mt-4 flex flex-wrap items-center justify-between gap-2 bg-surface-warm/50 sm:gap-4"
      >
        <p className="text-sm font-medium text-ink-muted">Total a pagar</p>
        <p className="font-display text-2xl font-bold tabular-nums text-ink">
          {formatPrice(data.total)}
        </p>
      </Card>

      <div className="mt-6">
        {data.forma_pago_codigo === 'MERCADOPAGO' ? (
          <CheckoutProPanel pedidoId={data.id} monto={data.total} />
        ) : (
          <CardPaymentPanel
            pedidoId={data.id}
            monto={data.total}
            onSuccess={() => navigate(`/pagar/${data.id}/resultado`)}
          />
        )}
      </div>
    </PageContainer>
  )
}
