import { Link, useParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import { PaymentResultView, usePago } from '@/features/payments'
import { errorMessageFor, isApiError, toApiError } from '@/shared/api'
import { Skeleton } from '@/shared/ui'

import { parsePedidoId } from './parse-pedido-id'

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

export function PagoResultadoPage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const parsedId = parsePedidoId(pedidoId)
  const pagoQuery = usePago(parsedId, { polling: true })
  const detailQuery = usePedidoDetail(parsedId)

  if (parsedId === null) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Resultado del pago</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          El número de pedido no es válido.
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  if (pagoQuery.isLoading) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Resultado del pago</h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-slate-600">
            Cargando estado del pago...
          </p>
          <Skeleton className="h-40 w-full" />
        </div>
      </section>
    )
  }

  if (pagoQuery.isError) {
    const apiError = toApiError(pagoQuery.error)
    const notFound = isApiError(apiError) && apiError.status === 404
    const message = notFound
      ? 'No encontramos el pago de este pedido.'
      : errorMessageFor(apiError).message

    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Resultado del pago</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          {message}
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  const pago = pagoQuery.data
  if (!pago) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Resultado del pago</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          No encontramos el pago de este pedido.
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  const detailError = detailQuery.isError
    ? errorMessageFor(toApiError(detailQuery.error)).message
    : null

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <BackToOrdersLink />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">Resultado del pago</h1>

      {detailError ? (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {detailError}
        </p>
      ) : null}

      <div className="mt-6">
        <PaymentResultView
          pago={pago}
          orderState={detailQuery.data?.estado_codigo}
          retryHref={`/pagar/${parsedId}`}
        />
      </div>
    </section>
  )
}
