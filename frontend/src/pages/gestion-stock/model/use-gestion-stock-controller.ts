import { useState } from 'react'

import {
  mapProductError,
  useManagementProducts,
  useUpdateProductAvailability,
  useUpdateProductStock,
  type ManagementProductSummary,
} from '@/features/products'
import { useDebouncedValue, usePaginatedSkip } from '@/shared/lib'

export const GESTION_STOCK_PAGE_SIZE = 10

export type StockMode = 'incremento' | 'absoluto'
export type StockAvailabilityFilter = 'all' | 'true' | 'false'

export function useGestionStockController() {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), 300)
  const [disponibilidad, setDisponibilidadState] = useState<StockAvailabilityFilter>('all')
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const filterKey = `${debouncedSearch}|${disponibilidad}|${includeDeleted}`
  const [skip, setSkip] = usePaginatedSkip(filterKey)
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  const [modes, setModes] = useState<Record<number, StockMode>>({})
  const [rowError, setRowError] = useState<Record<number, string | null>>({})
  const [busyRow, setBusyRow] = useState<number | null>(null)

  const { data, isLoading, isError } = useManagementProducts({
    skip,
    limit: GESTION_STOCK_PAGE_SIZE,
    busqueda: debouncedSearch || undefined,
    disponible: disponibilidad === 'all' ? undefined : disponibilidad === 'true',
    incluir_eliminados: includeDeleted,
  })
  const stockMutation = useUpdateProductStock()
  const availabilityMutation = useUpdateProductAvailability()

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + GESTION_STOCK_PAGE_SIZE < total

  function amountFor(id: number): string {
    return amounts[id] ?? ''
  }

  function modeFor(id: number): StockMode {
    return modes[id] ?? 'incremento'
  }

  function setAmount(id: number, value: string) {
    setAmounts((current) => ({ ...current, [id]: value }))
  }

  function setMode(id: number, value: StockMode) {
    setModes((current) => ({ ...current, [id]: value }))
  }

  function setDisponibilidad(next: StockAvailabilityFilter) {
    setDisponibilidadState(next)
    setSkip(0)
  }

  function toggleIncludeDeleted(checked: boolean) {
    setIncludeDeleted(checked)
    setSkip(0)
  }

  async function handleQuickStep(product: ManagementProductSummary, delta: -1 | 1) {
    if (product.deleted_at || busyRow === product.id) return
    if (delta < 0 && product.stock_cantidad <= 0) return

    setBusyRow(product.id)
    setRowError((current) => ({ ...current, [product.id]: null }))
    try {
      await stockMutation.mutateAsync({
        id: product.id,
        payload: { cantidad: delta, operacion: 'incremento' },
      })
    } catch (err) {
      const mapped = mapProductError(err)
      setRowError((current) => ({
        ...current,
        [product.id]: mapped.form ?? mapped.field ?? 'No se pudo actualizar el stock.',
      }))
    } finally {
      setBusyRow(null)
    }
  }

  async function handleAdjust(product: ManagementProductSummary) {
    const raw = amountFor(product.id).trim()
    const cantidad = Number(raw)
    if (raw === '' || !Number.isInteger(cantidad)) {
      setRowError((current) => ({ ...current, [product.id]: 'Ingresá una cantidad entera.' }))
      return
    }

    setBusyRow(product.id)
    setRowError((current) => ({ ...current, [product.id]: null }))
    try {
      await stockMutation.mutateAsync({
        id: product.id,
        payload: { cantidad, operacion: modeFor(product.id) },
      })
      setAmount(product.id, '')
    } catch (err) {
      const mapped = mapProductError(err)
      setRowError((current) => ({
        ...current,
        [product.id]: mapped.form ?? mapped.field ?? 'No se pudo actualizar el stock.',
      }))
    } finally {
      setBusyRow(null)
    }
  }

  async function handleToggleAvailability(product: ManagementProductSummary) {
    setBusyRow(product.id)
    setRowError((current) => ({ ...current, [product.id]: null }))
    try {
      await availabilityMutation.mutateAsync({ id: product.id, disponible: !product.disponible })
    } catch (err) {
      const mapped = mapProductError(err)
      setRowError((current) => ({
        ...current,
        [product.id]: mapped.form ?? mapped.field ?? 'No se pudo actualizar la disponibilidad.',
      }))
    } finally {
      setBusyRow(null)
    }
  }

  return {
    skip,
    search,
    setSearch,
    disponibilidad,
    setDisponibilidad,
    includeDeleted,
    toggleIncludeDeleted,
    items,
    total,
    canPrev,
    canNext,
    goPrev: () => setSkip(Math.max(0, skip - GESTION_STOCK_PAGE_SIZE)),
    goNext: () => setSkip(skip + GESTION_STOCK_PAGE_SIZE),
    goToSkip: setSkip,
    isLoading,
    isError,
    rowError,
    busyRow,
    amountFor,
    modeFor,
    setAmount,
    setMode,
    handleQuickStep,
    handleAdjust,
    handleToggleAvailability,
  }
}
