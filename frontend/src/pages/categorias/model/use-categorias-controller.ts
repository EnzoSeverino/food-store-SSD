import { useMemo, useState } from 'react'

import {
  mapCategoryError,
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
  type CategoryTreeNode,
} from '@/features/categories'

export type CategoryModalMode =
  { kind: 'create'; parentId: number | null } | { kind: 'edit'; node: CategoryTreeNode } | null

function collectDescendantIds(node: CategoryTreeNode): Set<number> {
  const ids = new Set<number>([node.id])
  for (const child of node.subcategories) {
    for (const id of collectDescendantIds(child)) ids.add(id)
  }
  return ids
}

function filterOutIds(nodes: CategoryTreeNode[], excluded: Set<number>): CategoryTreeNode[] {
  return nodes
    .filter((n) => !excluded.has(n.id))
    .map((n) => ({ ...n, subcategories: filterOutIds(n.subcategories, excluded) }))
}

export function useCategoriasController() {
  const { data: categories = [], isLoading, isError } = useCategories()
  const createMutation = useCreateCategory()
  const updateMutation = useUpdateCategory()
  const deleteMutation = useDeleteCategory()

  const [mode, setMode] = useState<CategoryModalMode>(null)
  const [nombre, setNombre] = useState('')
  const [padreId, setPadreId] = useState<number | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [parentFieldError, setParentFieldError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CategoryTreeNode | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const parentOptions = useMemo(() => {
    if (mode?.kind === 'edit') {
      const excluded = collectDescendantIds(mode.node)
      return filterOutIds(categories, excluded)
    }
    return categories
  }, [categories, mode])

  function openCreate(parentId: number | null) {
    setMode({ kind: 'create', parentId })
    setNombre('')
    setPadreId(parentId)
    setFormError(null)
    setFieldError(null)
    setParentFieldError(null)
    setActionError(null)
  }

  function openEdit(node: CategoryTreeNode) {
    setMode({ kind: 'edit', node })
    setNombre(node.nombre)
    setPadreId(node.padre_id)
    setFormError(null)
    setFieldError(null)
    setParentFieldError(null)
    setActionError(null)
  }

  function closeModal() {
    setMode(null)
    setNombre('')
    setPadreId(null)
    setFormError(null)
    setFieldError(null)
    setParentFieldError(null)
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    setFieldError(null)
    setParentFieldError(null)
    const trimmed = nombre.trim()
    if (!trimmed) {
      setFieldError('El nombre es requerido.')
      return
    }
    try {
      if (mode?.kind === 'edit') {
        await updateMutation.mutateAsync({
          id: mode.node.id,
          payload: { nombre: trimmed, padre_id: padreId },
        })
      } else {
        await createMutation.mutateAsync({ nombre: trimmed, padre_id: padreId })
      }
      closeModal()
    } catch (err) {
      const mapped = mapCategoryError(err)
      setFormError(mapped.form)
      setFieldError(mapped.field)
      setParentFieldError(mapped.parentField)
    }
  }

  function requestDelete(node: CategoryTreeNode) {
    setActionError(null)
    setDeleteTarget(node)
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
    } catch (err) {
      const mapped = mapCategoryError(err)
      setActionError(mapped.form ?? mapped.field)
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return {
    categories,
    isLoading,
    isError,
    mode,
    selectedCategoryId: mode?.kind === 'edit' ? mode.node.id : null,
    nombre,
    setNombre,
    padreId,
    setPadreId,
    formError,
    fieldError,
    parentFieldError,
    deleteTarget,
    actionError,
    parentOptions,
    isSaving,
    isDeleting: deleteMutation.isPending,
    openCreate,
    openEdit,
    closeModal,
    handleSubmit,
    requestDelete,
    cancelDelete,
    confirmDelete,
  }
}
