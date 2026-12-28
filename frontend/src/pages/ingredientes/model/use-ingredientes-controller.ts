import { useState } from 'react'

import {
  mapIngredientError,
  useCreateIngredient,
  useDeleteIngredient,
  useIngredients,
  useUpdateIngredient,
  type Ingredient,
} from '@/features/ingredients'

export const INGREDIENTES_PAGE_SIZE = 10

export type IngredientModalMode =
  { kind: 'create' } | { kind: 'edit'; ingredient: Ingredient } | null
export type AllergenFilter = 'all' | 'true' | 'false'

function toFilterValue(value: AllergenFilter): boolean | undefined {
  if (value === 'all') return undefined
  return value === 'true'
}

export function useIngredientesController() {
  const [skip, setSkip] = useState(0)
  const [filter, setFilter] = useState<AllergenFilter>('all')
  const { data, isLoading, isError } = useIngredients({
    skip,
    limit: INGREDIENTES_PAGE_SIZE,
    es_alergeno: toFilterValue(filter),
  })

  const createMutation = useCreateIngredient()
  const updateMutation = useUpdateIngredient()
  const deleteMutation = useDeleteIngredient()

  const [mode, setMode] = useState<IngredientModalMode>(null)
  const [nombre, setNombre] = useState('')
  const [esAlergeno, setEsAlergeno] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + INGREDIENTES_PAGE_SIZE < total

  function openCreate() {
    setMode({ kind: 'create' })
    setNombre('')
    setEsAlergeno(false)
    setFormError(null)
    setFieldError(null)
  }

  function openEdit(ingredient: Ingredient) {
    setMode({ kind: 'edit', ingredient })
    setNombre(ingredient.nombre)
    setEsAlergeno(ingredient.es_alergeno)
    setFormError(null)
    setFieldError(null)
  }

  function closeModal() {
    setMode(null)
    setNombre('')
    setEsAlergeno(false)
    setFormError(null)
    setFieldError(null)
  }

  function handleFilterChange(next: AllergenFilter) {
    setFilter(next)
    setSkip(0)
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    setFieldError(null)
    const trimmed = nombre.trim()
    if (!trimmed) {
      setFieldError('El nombre es requerido.')
      return
    }
    try {
      const payload = { nombre: trimmed, es_alergeno: esAlergeno }
      if (mode?.kind === 'edit') {
        await updateMutation.mutateAsync({ id: mode.ingredient.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      closeModal()
    } catch (err) {
      const mapped = mapIngredientError(err)
      setFormError(mapped.form)
      setFieldError(mapped.field)
    }
  }

  function requestDelete(ingredient: Ingredient) {
    setActionError(null)
    setDeleteTarget(ingredient)
  }

  function cancelDelete() {
    setDeleteTarget(null)
    setActionError(null)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
      if (items.length === 1 && skip > 0) {
        setSkip(Math.max(0, skip - INGREDIENTES_PAGE_SIZE))
      }
    } catch (err) {
      const mapped = mapIngredientError(err)
      setActionError(mapped.form ?? mapped.field)
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return {
    skip,
    filter,
    items,
    total,
    canPrev,
    canNext,
    goPrev: () => setSkip(Math.max(0, skip - INGREDIENTES_PAGE_SIZE)),
    goNext: () => setSkip(skip + INGREDIENTES_PAGE_SIZE),
    goToSkip: setSkip,
    isLoading,
    isError,
    mode,
    nombre,
    setNombre,
    esAlergeno,
    setEsAlergeno,
    formError,
    fieldError,
    deleteTarget,
    actionError,
    isSaving,
    isDeleting: deleteMutation.isPending,
    openCreate,
    openEdit,
    closeModal,
    handleFilterChange,
    handleSubmit,
    requestDelete,
    cancelDelete,
    confirmDelete,
  }
}
