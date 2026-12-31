import { useEffect, useMemo, useRef, useState } from 'react'

import { useInfiniteIngredients, type Ingredient } from '@/features/ingredients'
import {
  mapProductError,
  useCreateProduct,
  useManagementProduct,
  useUpdateProduct,
  type ManagementProductSummary,
  type ProductCategoryLinkPayload,
  type ProductIngredientLinkPayload,
} from '@/features/products'

export const PRODUCT_INGREDIENTS_PAGE_SIZE = 100

export type ProductModalMode =
  { kind: 'create' } | { kind: 'edit'; product: ManagementProductSummary } | null

export interface ProductFormState {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: string
  stock_cantidad: string
  disponible: boolean
  categorias: ProductCategoryLinkPayload[]
  ingredientes: ProductIngredientLinkPayload[]
}

export const EMPTY_PRODUCT_FORM: ProductFormState = {
  nombre: '',
  descripcion: '',
  imagen_url: '',
  precio_base: '',
  stock_cantidad: '0',
  disponible: true,
  categorias: [],
  ingredientes: [],
}

export function toProductFormState(product?: {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  disponible: boolean
  stock_cantidad?: number
  categorias?: Array<{ id: number; es_principal: boolean }>
  ingredientes?: Array<{ id: number; es_removible: boolean }>
}): ProductFormState {
  if (!product) return EMPTY_PRODUCT_FORM
  return {
    nombre: product.nombre,
    descripcion: product.descripcion,
    imagen_url: product.imagen_url,
    precio_base: String(product.precio_base),
    stock_cantidad: String(product.stock_cantidad ?? 0),
    disponible: product.disponible,
    categorias: (product.categorias ?? []).map((c) => ({
      categoria_id: c.id,
      es_principal: c.es_principal,
    })),
    ingredientes: (product.ingredientes ?? []).map((i) => ({
      ingrediente_id: i.id,
      es_removible: i.es_removible,
    })),
  }
}

export function useProductFormState() {
  const [mode, setMode] = useState<ProductModalMode>(null)
  const [form, setForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM)
  const [isFormDirty, setIsFormDirty] = useState(false)
  const hydratedEditProductIdRef = useRef<number | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)

  const ingredientsQuery = useInfiniteIngredients(PRODUCT_INGREDIENTS_PAGE_SIZE)
  const editDetailQuery = useManagementProduct(mode?.kind === 'edit' ? mode.product.id : null, true)
  const createMutation = useCreateProduct()
  const updateMutation = useUpdateProduct()

  useEffect(() => {
    if (
      mode?.kind === 'edit' &&
      editDetailQuery.data &&
      editDetailQuery.data.id === mode.product.id &&
      !isFormDirty &&
      hydratedEditProductIdRef.current !== mode.product.id
    ) {
      hydratedEditProductIdRef.current = mode.product.id
      setForm(toProductFormState(editDetailQuery.data))
    }
  }, [mode, editDetailQuery.data, isFormDirty])

  const ingredientOptions = useMemo<Ingredient[]>(() => {
    const byId = new Map<number, Ingredient>()
    for (const page of ingredientsQuery.data?.pages ?? []) {
      for (const item of page.items) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item)
        }
      }
    }
    if (mode?.kind === 'edit' && editDetailQuery.data?.id === mode.product.id) {
      for (const linked of editDetailQuery.data.ingredientes ?? []) {
        if (!byId.has(linked.id)) {
          byId.set(linked.id, {
            id: linked.id,
            nombre: linked.nombre,
            es_alergeno: linked.es_alergeno,
          })
        }
      }
    }
    return Array.from(byId.values())
  }, [ingredientsQuery.data?.pages, mode, editDetailQuery.data])

  const ingredientsTotal = ingredientsQuery.data?.pages[0]?.total ?? ingredientOptions.length

  function openCreate() {
    setMode({ kind: 'create' })
    setForm(EMPTY_PRODUCT_FORM)
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function openEdit(product: ManagementProductSummary) {
    setMode({ kind: 'edit', product })
    setForm(toProductFormState(product))
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function closeModal() {
    setMode(null)
    setForm(EMPTY_PRODUCT_FORM)
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function setField<K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) {
    setIsFormDirty(true)
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleCategory(categoryId: number) {
    setIsFormDirty(true)
    setForm((current) => {
      const exists = current.categorias.find((c) => c.categoria_id === categoryId)
      if (exists) {
        const next = current.categorias.filter((c) => c.categoria_id !== categoryId)
        if (exists.es_principal && next.length > 0 && !next.some((c) => c.es_principal)) {
          next[0] = { ...next[0], es_principal: true }
        }
        return { ...current, categorias: next }
      }
      return {
        ...current,
        categorias: [
          ...current.categorias,
          { categoria_id: categoryId, es_principal: current.categorias.length === 0 },
        ],
      }
    })
  }

  function setPrincipalCategory(categoryId: number) {
    setIsFormDirty(true)
    setForm((current) => ({
      ...current,
      categorias: current.categorias.map((c) => ({
        ...c,
        es_principal: c.categoria_id === categoryId,
      })),
    }))
  }

  function toggleIngredient(ingredientId: number) {
    setIsFormDirty(true)
    setForm((current) => {
      const exists = current.ingredientes.find((i) => i.ingrediente_id === ingredientId)
      if (exists) {
        return {
          ...current,
          ingredientes: current.ingredientes.filter((i) => i.ingrediente_id !== ingredientId),
        }
      }
      return {
        ...current,
        ingredientes: [
          ...current.ingredientes,
          { ingrediente_id: ingredientId, es_removible: true },
        ],
      }
    })
  }

  function toggleIngredientRemovable(ingredientId: number) {
    setIsFormDirty(true)
    setForm((current) => ({
      ...current,
      ingredientes: current.ingredientes.map((i) =>
        i.ingrediente_id === ingredientId ? { ...i, es_removible: !i.es_removible } : i,
      ),
    }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    setFieldError(null)

    if (mode?.kind === 'edit' && !editDetailQuery.isSuccess) {
      return
    }

    const nombre = form.nombre.trim()
    const descripcion = form.descripcion.trim()
    const imagen_url = form.imagen_url.trim()
    const precio = Number(form.precio_base)
    const stock = Number(form.stock_cantidad)

    if (!nombre) return setFieldError('El nombre es requerido.')
    if (!descripcion) return setFieldError('La descripción es requerida.')
    if (!imagen_url) return setFieldError('La imagen es requerida.')
    if (!Number.isFinite(precio) || precio <= 0)
      return setFieldError('El precio debe ser mayor a 0.')
    if (mode?.kind !== 'edit' && (!Number.isInteger(stock) || stock < 0)) {
      return setFieldError('El stock debe ser un entero mayor o igual a 0.')
    }

    try {
      if (mode?.kind === 'edit') {
        await updateMutation.mutateAsync({
          id: mode.product.id,
          payload: {
            nombre,
            descripcion,
            imagen_url,
            precio_base: precio,
            disponible: form.disponible,
            categorias: form.categorias,
            ingredientes: form.ingredientes,
          },
        })
      } else {
        await createMutation.mutateAsync({
          nombre,
          descripcion,
          imagen_url,
          precio_base: precio,
          stock_cantidad: stock,
          disponible: form.disponible,
          categorias: form.categorias,
          ingredientes: form.ingredientes,
        })
      }
      closeModal()
    } catch (err) {
      const mapped = mapProductError(err)
      setFormError(mapped.form)
      setFieldError(mapped.field)
    }
  }

  return {
    mode,
    form,
    formError,
    fieldError,
    ingredientOptions,
    ingredientsTotal,
    hasMoreIngredients: Boolean(ingredientsQuery.hasNextPage),
    isLoadingMoreIngredients: ingredientsQuery.isFetchingNextPage,
    loadMoreIngredients: () => {
      void ingredientsQuery.fetchNextPage()
    },
    editDetailLoading: mode?.kind === 'edit' && editDetailQuery.isLoading,
    editDetailError: mode?.kind === 'edit' && editDetailQuery.isError,
    canSubmitEdit: mode?.kind !== 'edit' || editDetailQuery.isSuccess,
    isSaving: createMutation.isPending || updateMutation.isPending,
    openCreate,
    openEdit,
    closeModal,
    setField,
    toggleCategory,
    setPrincipalCategory,
    toggleIngredient,
    toggleIngredientRemovable,
    handleSubmit,
  }
}
