import { useCallback, useEffect, useRef, useState } from 'react'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  crearPago,
  crearPreferenciaPago,
  getPago,
  isApiError,
  queryKeys,
  sincronizarPago,
  toApiError,
  type CrearPagoPayload,
  type PagoResponse,
  type PagoStatus,
  type PreferenciaPagoResponse,
} from '@/shared/api'

import { isActivePaymentStatus, isTerminalPaymentStatus } from './payment-status'

export const PAYMENT_POLLING_INTERVAL_MS = 3000
export const PAYMENT_POLLING_MAX_DURATION_MS = 180_000

export function pagoQueryKey(pedidoId: number) {
  return queryKeys.pagos.byPedido(pedidoId)
}

export function isNonRetryablePaymentError(error: unknown): boolean {
  if (!error) {
    return false
  }
  const apiError = toApiError(error)
  return (
    isApiError(apiError) &&
    (apiError.status === 401 || apiError.status === 403 || apiError.status === 404)
  )
}

export function paymentRefetchInterval(
  polling: boolean,
  status: PagoStatus | undefined,
  queryStatus?: string,
  error?: unknown,
  timedOut = false,
): number | false {
  if (!polling || timedOut || !status) {
    return false
  }
  if (queryStatus === 'error') {
    if (error === undefined || isNonRetryablePaymentError(error)) {
      return false
    }
  }
  return isActivePaymentStatus(status) ? PAYMENT_POLLING_INTERVAL_MS : false
}

export interface UsePagoOptions {
  polling?: boolean
  maxDurationMs?: number
}

export function usePago(pedidoId: number | null, options: UsePagoOptions = {}) {
  const { polling = false, maxDurationMs = PAYMENT_POLLING_MAX_DURATION_MS } = options
  const isValidId = pedidoId !== null && Number.isInteger(pedidoId) && pedidoId > 0
  const pollStartedAtRef = useRef<number | null>(null)
  const prevPedidoIdRef = useRef(pedidoId)
  const [isPollingTimedOut, setIsPollingTimedOut] = useState(false)
  const timeoutIdRef = useRef<number | null>(null)

  const clearPollTimeout = useCallback(() => {
    if (timeoutIdRef.current !== null) {
      window.clearTimeout(timeoutIdRef.current)
      timeoutIdRef.current = null
    }
  }, [])

  const query = useQuery<PagoResponse>({
    queryKey: pagoQueryKey(pedidoId ?? 0),
    queryFn: isValidId ? ({ signal }) => getPago(pedidoId, { signal }) : skipToken,
    refetchInterval: (currentQuery) => {
      if (isPollingTimedOut) {
        return false
      }
      if (
        polling &&
        currentQuery.state.data?.mp_status &&
        isActivePaymentStatus(currentQuery.state.data.mp_status) &&
        pollStartedAtRef.current !== null &&
        Date.now() - pollStartedAtRef.current >= maxDurationMs
      ) {
        return false
      }
      return paymentRefetchInterval(
        polling,
        currentQuery.state.data?.mp_status,
        currentQuery.state.status,
        currentQuery.state.error ?? undefined,
        isPollingTimedOut,
      )
    },
  })

  const status = query.data?.mp_status
  const isErrorFatal =
    query.status === 'error' && (!status || isNonRetryablePaymentError(query.error))

  useEffect(() => {
    clearPollTimeout()

    if (!polling || !isValidId || !status || isTerminalPaymentStatus(status) || isErrorFatal) {
      if (status && isTerminalPaymentStatus(status)) {
        pollStartedAtRef.current = null
        setIsPollingTimedOut(false)
      }
      return
    }

    if (isPollingTimedOut) {
      return
    }

    if (pollStartedAtRef.current === null) {
      pollStartedAtRef.current = Date.now()
    }

    const elapsed = Date.now() - pollStartedAtRef.current
    const remaining = Math.max(0, maxDurationMs - elapsed)

    timeoutIdRef.current = window.setTimeout(() => {
      timeoutIdRef.current = null
      setIsPollingTimedOut(true)
    }, remaining)

    return clearPollTimeout
  }, [clearPollTimeout, isErrorFatal, isPollingTimedOut, isValidId, maxDurationMs, polling, status])

  useEffect(() => {
    if (prevPedidoIdRef.current === pedidoId) {
      return
    }
    prevPedidoIdRef.current = pedidoId
    pollStartedAtRef.current = null
    setIsPollingTimedOut(false)
    clearPollTimeout()
  }, [clearPollTimeout, pedidoId])

  const restartPolling = useCallback(() => {
    clearPollTimeout()
    pollStartedAtRef.current = Date.now()
    setIsPollingTimedOut(false)
    void query.refetch()
  }, [clearPollTimeout, query])

  return {
    ...query,
    isPollingTimedOut,
    restartPolling,
  }
}

export function useCrearPago() {
  const queryClient = useQueryClient()

  return useMutation<PagoResponse, Error, CrearPagoPayload>({
    mutationFn: (payload) => crearPago(payload),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pagoQueryKey(variables.pedido_id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.metricas.all }),
      ])
    },
  })
}

export function useCrearPreferenciaPago() {
  const queryClient = useQueryClient()

  return useMutation<PreferenciaPagoResponse, Error, number>({
    mutationFn: (pedidoId) => crearPreferenciaPago(pedidoId),
    onSuccess: async (_data, pedidoId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pagoQueryKey(pedidoId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.detail(pedidoId) }),
      ])
    },
  })
}

export function useSincronizarPago() {
  const queryClient = useQueryClient()

  return useMutation<PagoResponse, Error, number>({
    mutationFn: (pedidoId) => sincronizarPago(pedidoId),
    onSuccess: async (data, pedidoId) => {
      queryClient.setQueryData(pagoQueryKey(pedidoId), data)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.detail(pedidoId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.metricas.all }),
      ])
    },
  })
}
