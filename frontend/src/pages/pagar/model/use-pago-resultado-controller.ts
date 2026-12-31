import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

import { usePedidoDetail } from '@/features/order-visibility'
import {
  isActivePaymentStatus,
  isNonRetryablePaymentError,
  isTerminalPaymentStatus,
  usePago,
  useSincronizarPago,
} from '@/features/payments'
import { errorMessageFor, isApiError, queryKeys, toApiError, type PagoStatus } from '@/shared/api'
import { parsePositiveIntId } from '@/shared/lib'

export function usePagoResultadoController() {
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

  const isFatalPagoError =
    pagoQuery.isError && (!pago || isNonRetryablePaymentError(pagoQuery.error))

  let fatalErrorMessage: string | null = null
  if (isFatalPagoError) {
    const apiError = toApiError(pagoQuery.error)
    const notFound = isApiError(apiError) && apiError.status === 404
    fatalErrorMessage = notFound
      ? 'No encontramos el pago de este pedido.'
      : errorMessageFor(apiError).message
  }

  const transientPagoError = pagoQuery.isError
    ? 'No pudimos actualizar el estado en este momento. Seguiremos intentando automáticamente.'
    : null
  const detailError = detailQuery.isError
    ? errorMessageFor(toApiError(detailQuery.error)).message
    : null

  function handleRefresh() {
    if (parsedId === null || !pago) {
      return
    }
    if (isActivePaymentStatus(pago.mp_status)) {
      syncMutation.mutate(parsedId)
    }
    pagoQuery.restartPolling()
  }

  return {
    parsedId,
    pago,
    orderState: detailQuery.data?.estado_codigo,
    isLoading: pagoQuery.isLoading,
    fatalErrorMessage,
    transientPagoError,
    detailError,
    pollingTimedOut: pagoQuery.isPollingTimedOut,
    isRefreshing: pagoQuery.isFetching || syncMutation.isPending,
    handleRefresh,
  }
}
