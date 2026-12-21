import { keepPreviousData, useQuery } from '@tanstack/react-query'

import {
  getPedido,
  getPedidos,
  type PedidoDetailResponse,
  type PedidoListParams,
  type PedidoListResponse,
} from '@/shared/api'

export function pedidosListQueryKey(params: PedidoListParams) {
  return ['pedidos', 'list', params] as const
}

export function pedidoDetailQueryKey(id: number) {
  return ['pedidos', 'detail', id] as const
}

export function usePedidos(params: PedidoListParams = {}) {
  return useQuery<PedidoListResponse>({
    queryKey: pedidosListQueryKey(params),
    queryFn: () => getPedidos(params),
    placeholderData: keepPreviousData,
  })
}

export function usePedidoDetail(id: number | null) {
  const isValidId = id !== null && Number.isInteger(id) && id > 0

  return useQuery<PedidoDetailResponse>({
    queryKey: pedidoDetailQueryKey(id ?? 0),
    queryFn: () => getPedido(id as number),
    enabled: isValidId,
  })
}
