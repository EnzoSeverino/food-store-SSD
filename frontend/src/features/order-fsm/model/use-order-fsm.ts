import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  avanzarEstado,
  obtenerHistorial,
  type AvanzarEstadoPayload,
  type HistorialEstadoPedido,
  type PedidoEstadoResponse,
} from '@/shared/api'

export function orderHistoryQueryKey(pedidoId: number | null) {
  return ['pedidos', pedidoId, 'historial'] as const
}

export function useOrderHistory(pedidoId: number | null) {
  return useQuery<HistorialEstadoPedido[]>({
    queryKey: orderHistoryQueryKey(pedidoId),
    queryFn: () => obtenerHistorial(pedidoId as number),
    enabled: pedidoId !== null,
  })
}

export function useAvanzarEstado(pedidoId: number | null) {
  const queryClient = useQueryClient()

  return useMutation<PedidoEstadoResponse, Error, AvanzarEstadoPayload>({
    mutationFn: (payload) => {
      if (pedidoId === null) {
        return Promise.reject(new Error('Order id is required'))
      }

      return avanzarEstado(pedidoId, payload)
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: orderHistoryQueryKey(pedidoId) }),
  })
}
