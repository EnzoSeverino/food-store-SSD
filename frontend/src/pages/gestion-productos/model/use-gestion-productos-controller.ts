import { useMemo, useState } from 'react'

import { useCategories } from '@/features/categories'
import {
  mapProductError,
  useDeleteProduct,
  useManagementProducts,
  type ManagementProductSummary,
} from '@/features/products'
import { flattenCategoryOptions, useDebouncedValue, usePaginatedSkip } from '@/shared/lib'

import {
  EMPTY_PRODUCT_FORM,
  PRODUCT_INGREDIENTS_PAGE_SIZE,
  toProductFormState,
  useProductFormState,
  type ProductFormState,
  type ProductModalMode,
} from './use-product-form-state'

export {
  EMPTY_PRODUCT_FORM,
  PRODUCT_INGREDIENTS_PAGE_SIZE,
  toProductFormState,
  type ProductFormState,
  type ProductModalMode,
}

export const GESTION_PRODUCTOS_PAGE_SIZE = 10

export type AvailabilityFilter = 'all' | 'true' | 'false'

export function useGestionProductosController() {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), 300)
  const [categoriaId, setCategoriaIdState] = useState<number | null>(null)
  const [disponibilidad, setDisponibilidadState] = useState<AvailabilityFilter>('all')
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const filterKey = `${debouncedSearch}|${categoriaId ?? ''}|${disponibilidad}|${includeDeleted}`
  const [skip, setSkip] = usePaginatedSkip(filterKey)
  const [deleteTarget, setDeleteTarget] = useState<ManagementProductSummary | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const { data, isLoading, isError } = useManagementProducts({
    skip,
    limit: GESTION_PRODUCTOS_PAGE_SIZE,
    busqueda: debouncedSearch || undefined,
    categoria: categoriaId ?? undefined,
    disponible: disponibilidad === 'all' ? undefined : disponibilidad === 'true',
    incluir_eliminados: includeDeleted,
  })
  const categoriesQuery = useCategories()
  const deleteMutation = useDeleteProduct()
  const formState = useProductFormState()

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + GESTION_PRODUCTOS_PAGE_SIZE < total
  const categories = categoriesQuery.data ?? []
  const categoryOptions = useMemo(
    () => flattenCategoryOptions(categories, { separator: '- ' }),
    [categories],
  )

  function setCategoriaId(next: number | null) {
    setCategoriaIdState(next)
    setSkip(0)
  }

  function setDisponibilidad(next: AvailabilityFilter) {
    setDisponibilidadState(next)
    setSkip(0)
  }

  function requestDelete(product: ManagementProductSummary) {
    setActionError(null)
    setDeleteTarget(product)
  }

  function cancelDelete() {
    setDeleteTarget(null)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
      if (items.length === 1 && skip > 0) setSkip(Math.max(0, skip - GESTION_PRODUCTOS_PAGE_SIZE))
    } catch (err) {
      const mapped = mapProductError(err)
      setActionError(mapped.form ?? mapped.field)
    }
  }

  return {
    skip,
    search,
    setSearch,
    categoriaId,
    setCategoriaId,
    disponibilidad,
    setDisponibilidad,
    includeDeleted,
    setIncludeDeleted,
    items,
    total,
    canPrev,
    canNext,
    goPrev: () => setSkip(Math.max(0, skip - GESTION_PRODUCTOS_PAGE_SIZE)),
    goNext: () => setSkip(skip + GESTION_PRODUCTOS_PAGE_SIZE),
    goToSkip: setSkip,
    isLoading,
    isError,
    categories,
    categoryOptions,
    deleteTarget,
    actionError,
    isDeleting: deleteMutation.isPending,
    requestDelete,
    cancelDelete,
    confirmDelete,
    ...formState,
  }
}
