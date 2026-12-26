import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import { CardPaymentPanel, isActivePaymentStatus } from '@/features/payments'
import { errorMessageFor, toApiError } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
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

export function PagarPage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const parsedId = parsePedidoId(pedidoId)
  const navigate = useNavigate()
  const { data, isLoading, isError, error } = usePedidoDetail(parsedId)

  if (parsedId === null) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Pagar pedido</h1>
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
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Pagar pedido</h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-slate-600">
            Cargando pedido...
          </p>
          <Skeleton className="h-12 w-48" />
          <Skeleton className="h-32 w-full" />
        </div>
      </section>
    )
  }

  if (isError || !data) {
    const message = isError
      ? errorMessageFor(toApiError(error)).message
      : 'No pudimos cargar el pedido.'

    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Pagar pedido</h1>
        <p role="alert" className="mt-4 text-sm text-red-700">
          {message}
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  if (data.estado_codigo !== 'PENDIENTE') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Pagar pedido #{data.id}</h1>
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          Este pedido ya no está pendiente de pago, por lo que no se puede pagar.
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  if (data.forma_pago_codigo !== 'MERCADOPAGO') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Pagar pedido #{data.id}</h1>
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          El pago con tarjeta solo está disponible para pedidos con MercadoPago. Este pedido no se
          paga con MercadoPago.
        </p>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </section>
    )
  }

  if (data.pago && isActivePaymentStatus(data.pago.mp_status)) {
    return <Navigate to={`/pagar/${data.id}/resultado`} replace />
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <BackToOrdersLink />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">Pagar pedido #{data.id}</h1>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-600">Total a pagar</p>
        <p className="mt-1 text-2xl font-semibold text-slate-900">{formatPrice(data.total)}</p>
      </div>

      <div className="mt-6">
        <CardPaymentPanel
          pedidoId={data.id}
          monto={data.total}
          onSuccess={() => navigate(`/pagar/${data.id}/resultado`)}
        />
      </div>
    </section>
  )
}
