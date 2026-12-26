import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import {
  PaymentResultView,
  isNonRetryablePaymentError,
  isTerminalPaymentStatus,
  usePago,
} from '@/features/payments'
import { errorMessageFor, isApiError, queryKeys, toApiError, type PagoStatus } from '@/shared/api'
import { parsePositiveIntId } from '@/shared/lib'
import { Skeleton } from '@/shared/ui'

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
  const parsedId = parsePositiveIntId(pedidoId)
  const queryClient = useQueryClient()
  const pagoQuery = usePago(parsedId, { polling: true })
  const detailQuery = usePedidoDetail(parsedId)
  const prevStatusRef = useRef<PagoStatus | undefined>(undefined)
  const lastInvalidatedKeyRef = useRef<string | null>(null)
  const pago = pagoQuery.data

  useEffect(() => {
    prevStatusRef.current = undefined
    lastInvalidatedKeyRef.current = null
  }, [parsedId])

  useEffect(() => {
    if (parsedId === null || !pago) {
      return
    }

    const prevStatus = prevStatusRef.current
    const currentStatus = pago.mp_status
    prevStatusRef.current = currentStatus

    const transitionedToTerminal =
      prevStatus !== undefined &&
      prevStatus !== currentStatus &&
      isTerminalPaymentStatus(currentStatus)
    const approvedWhileOrderPending =
      currentStatus === 'approved' && detailQuery.data?.estado_codigo === 'PENDIENTE'

    if (!transitionedToTerminal && !approvedWhileOrderPending) {
      return
    }

    const invalidationKey = `${parsedId}:${currentStatus}:${pago.updated_at}`
    if (lastInvalidatedKeyRef.current === invalidationKey) {
      return
    }
    lastInvalidatedKeyRef.current = invalidationKey

    void Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.detail(parsedId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.metricas.all }),
    ])
  }, [detailQuery.data?.estado_codigo, pago, parsedId, queryClient])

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

  const isFatalPagoError =
    pagoQuery.isError && (!pago || isNonRetryablePaymentError(pagoQuery.error))

  if (isFatalPagoError) {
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

  const transientPagoError = pagoQuery.isError
    ? 'No pudimos actualizar el estado en este momento. Seguiremos intentando automáticamente.'
    : null
  const detailError = detailQuery.isError
    ? errorMessageFor(toApiError(detailQuery.error)).message
    : null

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <BackToOrdersLink />
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">Resultado del pago</h1>

      {transientPagoError ? (
        <p role="status" className="mt-4 text-sm text-amber-800">
          {transientPagoError}
        </p>
      ) : null}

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
          pollingTimedOut={pagoQuery.isPollingTimedOut}
          isRefreshing={pagoQuery.isFetching}
          onRefresh={pagoQuery.restartPolling}
        />
      </div>
    </section>
  )
}
