import { useEffect, useState } from 'react'

import { usePedidoDetail, usePedidos } from '@/features/order-visibility'
import type { EstadoPedidoCodigo, PedidoListParams } from '@/shared/api'
import { useDebouncedValue } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'

export const GESTION_PEDIDOS_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

export function useGestionPedidosController() {
  const user = useAuthStore((state) => state.user)
  const roles = user?.roles ?? []

  const [estado, setEstado] = useState<EstadoPedidoCodigo | ''>('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS)
  const [skip, setSkip] = useState(0)
  const [selectedPedidoId, setSelectedPedidoId] = useState<number | null>(null)

  useEffect(() => {
    setSkip(0)
  }, [estado, desde, hasta, debouncedSearch])

  const params: PedidoListParams = { skip, limit: GESTION_PEDIDOS_PAGE_SIZE }
  if (estado) {
    params.estado = estado
  }
  if (desde) {
    params.desde = desde
  }
  if (hasta) {
    params.hasta = hasta
  }
  if (debouncedSearch) {
    params.busqueda = debouncedSearch
  }

  const hasInvalidDateRange = Boolean(desde && hasta && desde > hasta)
  const listQuery = usePedidos(params, { enabled: !hasInvalidDateRange })
  const detailQuery = usePedidoDetail(selectedPedidoId)

  const items = listQuery.data?.items ?? []
  const total = listQuery.data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + GESTION_PEDIDOS_PAGE_SIZE < total

  return {
    roles,
    estado,
    setEstado,
    desde,
    setDesde,
    hasta,
    setHasta,
    search,
    setSearch,
    hasInvalidDateRange,
    items,
    total,
    canPrev,
    canNext,
    goPrev: () => setSkip((current) => Math.max(0, current - GESTION_PEDIDOS_PAGE_SIZE)),
    goNext: () => setSkip((current) => current + GESTION_PEDIDOS_PAGE_SIZE),
    isLoading: listQuery.isLoading,
    isError: listQuery.isError,
    error: listQuery.error,
    selectedPedidoId,
    setSelectedPedidoId,
    detailQuery,
  }
}
