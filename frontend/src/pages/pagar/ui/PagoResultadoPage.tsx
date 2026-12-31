import { PaymentResultView } from '@/features/payments'
import { Alert, BackLink, PageContainer, Skeleton } from '@/shared/ui'

import { usePagoResultadoController } from '../model/use-pago-resultado-controller'

export function PagoResultadoPage() {
  const controller = usePagoResultadoController()

  if (controller.parsedId === null) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
        </h1>
        <Alert variant="error" className="mt-4">
          El número de pedido no es válido.
        </Alert>
        <div className="mt-6">
          <BackLink to="/pedidos">Volver a mis pedidos</BackLink>
        </div>
      </PageContainer>
    )
  }

  if (controller.isLoading) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
        </h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            Cargando estado del pago...
          </p>
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      </PageContainer>
    )
  }

  if (controller.fatalErrorMessage) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
        </h1>
        <Alert variant="error" className="mt-4">
          {controller.fatalErrorMessage}
        </Alert>
        <div className="mt-6">
          <BackLink to="/pedidos">Volver a mis pedidos</BackLink>
        </div>
      </PageContainer>
    )
  }

  if (!controller.pago) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
        </h1>
        <Alert variant="error" className="mt-4">
          No encontramos el pago de este pedido.
        </Alert>
        <div className="mt-6">
          <BackLink to="/pedidos">Volver a mis pedidos</BackLink>
        </div>
      </PageContainer>
    )
  }

  return (
    <PageContainer size="md">
      <BackLink to="/pedidos">Volver a mis pedidos</BackLink>
      <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        Resultado del pago
      </h1>

      {controller.transientPagoError ? (
        <p
          role="status"
          className="mt-4 rounded-lg border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-sm text-warning-800"
        >
          {controller.transientPagoError}
        </p>
      ) : null}

      {controller.detailError ? (
        <Alert variant="error" className="mt-4">
          {controller.detailError}
        </Alert>
      ) : null}

      <div className="mt-6">
        <PaymentResultView
          pago={controller.pago}
          orderState={controller.orderState}
          retryHref={`/pagar/${controller.parsedId}`}
          pollingTimedOut={controller.pollingTimedOut}
          isRefreshing={controller.isRefreshing}
          onRefresh={controller.handleRefresh}
        />
      </div>
    </PageContainer>
  )
}
