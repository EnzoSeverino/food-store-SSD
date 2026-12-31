import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import {
  PaymentResultView,
  isActivePaymentStatus,
  isNonRetryablePaymentError,
  isTerminalPaymentStatus,
  usePago,
  useSincronizarPago,
} from '@/features/payments'
import { errorMessageFor, isApiError, queryKeys, toApiError, type PagoStatus } from '@/shared/api'
import { parsePositiveIntId } from '@/shared/lib'
import { Alert, PageContainer, Skeleton } from '@/shared/ui'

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

export function PagoResultadoPage() {
  const { pedidoId } = useParams<{ pedidoId: string }>()
  const [searchParams] = useSearchParams()
  const parsedId = parsePositiveIntId(pedidoId)
  const queryClient = useQueryClient()
  const pagoQuery = usePago(parsedId, { polling: true })
  const syncMutation = useSincronizarPago()
  const detailQuery = usePedidoDetail(parsedId)
  const prevStatusRef = useRef<PagoStatus | undefined>(undefined)
  const lastInvalidatedKeyRef = useRef<string | null>(null)
  const autoSyncedPedidoIdRef = useRef<number | null>(null)
  const trackedPedidoIdRef = useRef<number | null>(parsedId)
  const pago = pagoQuery.data
  const hasReturnPaymentParam = Boolean(
    searchParams.get('payment_id') || searchParams.get('collection_id'),
  )

  useEffect(() => {
    if (trackedPedidoIdRef.current === parsedId) {
      return
    }
    trackedPedidoIdRef.current = parsedId
    prevStatusRef.current = undefined
    lastInvalidatedKeyRef.current = null
    autoSyncedPedidoIdRef.current = null
  }, [parsedId])

  useEffect(() => {
    if (parsedId === null || !pago || !isActivePaymentStatus(pago.mp_status)) {
      return
    }
    const shouldAutoSync = pago.mp_status_detail === 'checkout_pro_pending' || hasReturnPaymentParam
    if (!shouldAutoSync || autoSyncedPedidoIdRef.current === parsedId) {
      return
    }
    autoSyncedPedidoIdRef.current = parsedId
    syncMutation.mutate(parsedId)
  }, [hasReturnPaymentParam, pago, parsedId, syncMutation.mutate])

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
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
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

  if (pagoQuery.isLoading) {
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

  const isFatalPagoError =
    pagoQuery.isError && (!pago || isNonRetryablePaymentError(pagoQuery.error))

  if (isFatalPagoError) {
    const apiError = toApiError(pagoQuery.error)
    const notFound = isApiError(apiError) && apiError.status === 404
    const message = notFound
      ? 'No encontramos el pago de este pedido.'
      : errorMessageFor(apiError).message

    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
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

  if (!pago) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Resultado del pago
        </h1>
        <Alert variant="error" className="mt-4">
          No encontramos el pago de este pedido.
        </Alert>
        <div className="mt-6">
          <BackToOrdersLink />
        </div>
      </PageContainer>
    )
  }

  const transientPagoError = pagoQuery.isError
    ? 'No pudimos actualizar el estado en este momento. Seguiremos intentando automáticamente.'
    : null
  const detailError = detailQuery.isError
    ? errorMessageFor(toApiError(detailQuery.error)).message
    : null

  return (
    <PageContainer size="md">
      <BackToOrdersLink />
      <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        Resultado del pago
      </h1>

      {transientPagoError ? (
        <p
          role="status"
          className="mt-4 rounded-lg border border-warning-200 bg-warning-50 px-3.5 py-2.5 text-sm text-warning-800"
        >
          {transientPagoError}
        </p>
      ) : null}

      {detailError ? (
        <Alert variant="error" className="mt-4">
          {detailError}
        </Alert>
      ) : null}

      <div className="mt-6">
        <PaymentResultView
          pago={pago}
          orderState={detailQuery.data?.estado_codigo}
          retryHref={`/pagar/${parsedId}`}
          pollingTimedOut={pagoQuery.isPollingTimedOut}
          isRefreshing={pagoQuery.isFetching || syncMutation.isPending}
          onRefresh={() => {
            if (isActivePaymentStatus(pago.mp_status)) {
              syncMutation.mutate(parsedId)
            }
            pagoQuery.restartPolling()
          }}
        />
      </div>
    </PageContainer>
  )
}
