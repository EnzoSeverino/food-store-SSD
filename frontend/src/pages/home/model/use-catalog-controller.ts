import { useEffect, useMemo, useState } from 'react'

import { useCategories } from '@/features/categories'
import { useCatalogAllergens } from '@/features/ingredients'
import { useProducts } from '@/features/products'
import { flattenCategoryOptions, useDebouncedValue } from '@/shared/lib'

export const CATALOG_PAGE_SIZE = 12

export function useCatalogController() {
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState<number | ''>('')
  const [precioMin, setPrecioMin] = useState('')
  const [precioMax, setPrecioMax] = useState('')
  const [excludedAllergens, setExcludedAllergens] = useState<number[]>([])
  const [skip, setSkip] = useState(0)

  const debouncedBusqueda = useDebouncedValue(busqueda.trim(), 300)
  const debouncedPrecioMin = useDebouncedValue(precioMin, 300)
  const debouncedPrecioMax = useDebouncedValue(precioMax, 300)

  useEffect(() => {
    setSkip(0)
  }, [debouncedBusqueda, categoria, debouncedPrecioMin, debouncedPrecioMax, excludedAllergens])

  const categoriesQuery = useCategories()
  const allergensQuery = useCatalogAllergens()
  const allergenIngredients = useMemo(
    () => allergensQuery.data ?? [],
    [allergensQuery.data],
  )
  const categoryOptions = useMemo(
    () => flattenCategoryOptions(categoriesQuery.data ?? [], { separator: '- ' }),
    [categoriesQuery.data],
  )

  const minValue = debouncedPrecioMin === '' ? undefined : Number(debouncedPrecioMin)
  const maxValue = debouncedPrecioMax === '' ? undefined : Number(debouncedPrecioMax)
  const hasInvalidRange =
    (debouncedPrecioMin !== '' && Number.isNaN(minValue)) ||
    (debouncedPrecioMax !== '' && Number.isNaN(maxValue)) ||
    (minValue !== undefined && maxValue !== undefined && minValue > maxValue)

  const serializedAllergens = useMemo(
    () => [...excludedAllergens].sort((a, b) => a - b).join(','),
    [excludedAllergens],
  )

  const productsQuery = useProducts(
    {
      skip,
      limit: CATALOG_PAGE_SIZE,
      categoria: categoria === '' ? undefined : categoria,
      busqueda: debouncedBusqueda || undefined,
      precio_min: minValue !== undefined && !Number.isNaN(minValue) ? minValue : undefined,
      precio_max: maxValue !== undefined && !Number.isNaN(maxValue) ? maxValue : undefined,
      excluir_alergenos: serializedAllergens || undefined,
    },
    { enabled: !hasInvalidRange },
  )

  const items = productsQuery.data?.items ?? []
  const total = productsQuery.data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + CATALOG_PAGE_SIZE < total

  function toggleAllergen(id: number) {
    setExcludedAllergens((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    )
  }

  function clearFilters() {
    setBusqueda('')
    setCategoria('')
    setPrecioMin('')
    setPrecioMax('')
    setExcludedAllergens([])
    setSkip(0)
  }

  function goPrev() {
    setSkip(Math.max(0, skip - CATALOG_PAGE_SIZE))
  }

  function goNext() {
    setSkip(skip + CATALOG_PAGE_SIZE)
  }

  return {
    busqueda,
    setBusqueda,
    categoria,
    setCategoria,
    precioMin,
    setPrecioMin,
    precioMax,
    setPrecioMax,
    excludedAllergens,
    toggleAllergen,
    clearFilters,
    skip,
    canPrev,
    canNext,
    goPrev,
    goNext,
    hasInvalidRange,
    allergenIngredients,
    allergensLoading: allergensQuery.isLoading,
    categoryOptions,
    items,
    total,
    isLoading: productsQuery.isLoading,
    isError: productsQuery.isError,
  }
}
