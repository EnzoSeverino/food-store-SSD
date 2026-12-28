import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query'

import {
  getPedido,
  getPedidos,
  queryKeys,
  type PedidoDetailResponse,
  type PedidoListParams,
  type PedidoListResponse,
} from '@/shared/api'

export interface PedidosQueryOptions {
  enabled?: boolean
}

export function pedidosListQueryKey(params: PedidoListParams) {
  return queryKeys.pedidos.list(params)
}

export function pedidoDetailQueryKey(id: number) {
  return queryKeys.pedidos.detail(id)
}

export function usePedidos(params: PedidoListParams = {}, options: PedidosQueryOptions = {}) {
  return useQuery<PedidoListResponse>({
    queryKey: pedidosListQueryKey(params),
    queryFn: ({ signal }) => getPedidos(params, { signal }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

export function usePedidoDetail(id: number | null) {
  const isValidId = id !== null && Number.isInteger(id) && id > 0

  return useQuery<PedidoDetailResponse>({
    queryKey: pedidoDetailQueryKey(id ?? 0),
    queryFn: isValidId ? ({ signal }) => getPedido(id, { signal }) : skipToken,
  })
}
