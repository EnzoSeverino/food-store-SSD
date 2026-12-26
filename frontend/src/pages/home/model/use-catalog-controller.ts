import { useEffect, useMemo, useRef, useState } from 'react'

import { useCartItemCount, useCartTotal } from '@/features/cart'
import { useCategories } from '@/features/categories'
import { useCatalogAllergens } from '@/features/ingredients'
import { useProducts, type PublicProductSummary } from '@/features/products'
import { usePublicConfiguracion } from '@/features/system-config'
import { isItemVisible, navItemForPath } from '@/shared/config/navigation'
import { flattenCategoryOptions, useDebouncedValue } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'
import { cartProductFromSummary, useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'

export const CATALOG_PAGE_SIZE = 12
export const QUICK_ADD_COOLDOWN_MS = 350

function normalizePublicText(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function useCatalogController() {
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState<number | ''>('')
  const [precioMin, setPrecioMin] = useState('')
  const [precioMax, setPrecioMax] = useState('')
  const [excludedAllergens, setExcludedAllergens] = useState<number[]>([])
  const [skip, setSkip] = useState(0)
  const [addingProductIds, setAddingProductIds] = useState<number[]>([])
  const quickAddTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  const debouncedBusqueda = useDebouncedValue(busqueda.trim(), 300)
  const debouncedPrecioMin = useDebouncedValue(precioMin, 300)
  const debouncedPrecioMax = useDebouncedValue(precioMax, 300)

  useEffect(() => {
    setSkip(0)
  }, [debouncedBusqueda, categoria, debouncedPrecioMin, debouncedPrecioMax, excludedAllergens])

  useEffect(() => {
    const timers = quickAddTimersRef.current
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const categoriesQuery = useCategories()
  const allergensQuery = useCatalogAllergens()
  const publicConfigQuery = usePublicConfiguracion()

  const user = useAuthStore((state) => state.user)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const addItem = useCartStore((state) => state.addItem)
  const pushToast = useUiStore((state) => state.pushToast)
  const activeToastCount = useUiStore((state) => state.toasts.length)
  const cartItemCount = useCartItemCount()
  const cartTotal = useCartTotal()

  const cartNavItem = navItemForPath('/carrito')
  const canUseCart =
    isAuthenticated &&
    user !== null &&
    cartNavItem !== undefined &&
    isItemVisible(cartNavItem, user.roles)

  const allergenIngredients = useMemo(
    () => allergensQuery.data ?? [],
    [allergensQuery.data],
  )
  const rootCategories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  )
  const categoryOptions = useMemo(
    () => flattenCategoryOptions(rootCategories, { separator: '- ' }),
    [rootCategories],
  )

  const mensajeSistema = normalizePublicText(publicConfigQuery.data?.mensaje_sistema)
  const zonaEntrega = normalizePublicText(publicConfigQuery.data?.zona_entrega)
  const horarioAtencion = normalizePublicText(publicConfigQuery.data?.horario_atencion)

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

  function quickAddProduct(product: PublicProductSummary) {
    if (!canUseCart || !product.disponible || !product.hay_stock) {
      return
    }
    if (quickAddTimersRef.current.has(product.id)) {
      return
    }

    addItem(cartProductFromSummary(product), 1, null)
    pushToast({ message: `${product.nombre} se agregó al carrito.`, variant: 'success' })
    setAddingProductIds((current) =>
      current.includes(product.id) ? current : [...current, product.id],
    )

    const timer = setTimeout(() => {
      quickAddTimersRef.current.delete(product.id)
      setAddingProductIds((current) => current.filter((id) => id !== product.id))
    }, QUICK_ADD_COOLDOWN_MS)

    quickAddTimersRef.current.set(product.id, timer)
  }

  function isAddingProduct(productId: number): boolean {
    return addingProductIds.includes(productId)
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
    setSkip,
    canPrev,
    canNext,
    goPrev,
    goNext,
    hasInvalidRange,
    allergenIngredients,
    allergensLoading: allergensQuery.isLoading,
    rootCategories,
    categoryOptions,
    mensajeSistema,
    zonaEntrega,
    horarioAtencion,
    canUseCart,
    cartItemCount,
    cartTotal,
    activeToastCount,
    quickAddProduct,
    isAddingProduct,
    items,
    total,
    isLoading: productsQuery.isLoading,
    isError: productsQuery.isError,
  }
}
