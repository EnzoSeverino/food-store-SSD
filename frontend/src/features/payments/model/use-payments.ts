import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  crearPago,
  getPago,
  type CrearPagoPayload,
  type PagoResponse,
  type PagoStatus,
} from '@/shared/api'

import { isActivePaymentStatus } from './payment-status'

export const PAYMENT_POLLING_INTERVAL_MS = 3000

export function pagoQueryKey(pedidoId: number) {
  return ['pagos', pedidoId] as const
}

export function paymentRefetchInterval(
  polling: boolean,
  status: PagoStatus | undefined,
  queryStatus?: string,
): number | false {
  if (!polling || queryStatus === 'error' || !status) {
    return false
  }
  return isActivePaymentStatus(status) ? PAYMENT_POLLING_INTERVAL_MS : false
}

export interface UsePagoOptions {
  polling?: boolean
}

export function usePago(pedidoId: number | null, options: UsePagoOptions = {}) {
  const { polling = false } = options
  const isValidId = pedidoId !== null && Number.isInteger(pedidoId) && pedidoId > 0

  return useQuery<PagoResponse>({
    queryKey: pagoQueryKey(pedidoId ?? 0),
    queryFn: () => getPago(pedidoId as number),
    enabled: isValidId,
    refetchInterval: (query) =>
      paymentRefetchInterval(
        polling,
        query.state.data?.mp_status,
        query.state.status,
      ),
  })
}

export function useCrearPago() {
  const queryClient = useQueryClient()

  return useMutation<PagoResponse, Error, CrearPagoPayload>({
    mutationFn: (payload) => crearPago(payload),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pagoQueryKey(variables.pedido_id) }),
        queryClient.invalidateQueries({ queryKey: ['pedidos'] }),
      ])
    },
  })
}
