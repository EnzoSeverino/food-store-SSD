import { useState } from 'react'

import { usePedidoDetail, usePedidos } from '@/features/order-visibility'
import { useSincronizarPago } from '@/features/payments'
import type { EstadoPedidoCodigo, PedidoListParams } from '@/shared/api'
import { useDebouncedValue, usePaginatedSkip } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'

export const GESTION_PEDIDOS_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

export function useGestionPedidosController() {
  const user = useAuthStore((state) => state.user)
  const roles = user?.roles ?? []

  const [estado, setEstadoState] = useState<EstadoPedidoCodigo | ''>('')
  const [desde, setDesdeState] = useState('')
  const [hasta, setHastaState] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS)
  const filterKey = `${estado}|${desde}|${hasta}|${debouncedSearch}`
  const [skip, setSkip] = usePaginatedSkip(filterKey)
  const [selectedPedidoId, setSelectedPedidoId] = useState<number | null>(null)

  function setEstado(next: EstadoPedidoCodigo | '') {
    setEstadoState(next)
    setSkip(0)
  }

  function setDesde(next: string) {
    setDesdeState(next)
    setSkip(0)
  }

  function setHasta(next: string) {
    setHastaState(next)
    setSkip(0)
  }

  function clearFilters() {
    setEstadoState('')
    setDesdeState('')
    setHastaState('')
    setSearch('')
    setSkip(0)
  }

  function closeDetail() {
    setSelectedPedidoId(null)
  }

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
  const hasActiveFilters = Boolean(estado || desde || hasta || search.trim())
  const listQuery = usePedidos(params, { enabled: !hasInvalidDateRange })
  const detailQuery = usePedidoDetail(selectedPedidoId)
  const syncPagoMutation = useSincronizarPago()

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
    hasActiveFilters,
    clearFilters,
    hasInvalidDateRange,
    items,
    total,
    skip,
    canPrev,
    canNext,
    goPrev: () => setSkip((current) => Math.max(0, current - GESTION_PEDIDOS_PAGE_SIZE)),
    goNext: () => setSkip((current) => current + GESTION_PEDIDOS_PAGE_SIZE),
    goToSkip: setSkip,
    isLoading: listQuery.isLoading,
    isError: listQuery.isError,
    error: listQuery.error,
    selectedPedidoId,
    setSelectedPedidoId,
    closeDetail,
    detailQuery,
    syncPago: (pedidoId: number) => syncPagoMutation.mutate(pedidoId),
    isSyncingPago: syncPagoMutation.isPending,
  }
}
