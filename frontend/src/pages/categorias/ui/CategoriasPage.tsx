import { useMemo, useState } from 'react'

import {
  CategorySelect,
  CategoryTree,
  mapCategoryError,
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from '@/features/categories'
import type { CategoryTreeNode } from '@/features/categories'
import { Button, Input, Modal } from '@/shared/ui'

type Mode = { kind: 'create'; parentId: number | null } | { kind: 'edit'; node: CategoryTreeNode } | null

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

export function CategoriasPage() {
  const { data: categories = [], isLoading, isError } = useCategories()
  const createMutation = useCreateCategory()
  const updateMutation = useUpdateCategory()
  const deleteMutation = useDeleteCategory()

  const [mode, setMode] = useState<Mode>(null)
  const [nombre, setNombre] = useState('')
  const [padreId, setPadreId] = useState<number | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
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
  }

  function openEdit(node: CategoryTreeNode) {
    setMode({ kind: 'edit', node })
    setNombre(node.nombre)
    setPadreId(node.padre_id)
    setFormError(null)
    setFieldError(null)
  }

  function closeModal() {
    setMode(null)
    setNombre('')
    setPadreId(null)
    setFormError(null)
    setFieldError(null)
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
      if (mode?.kind === 'edit') {
        await updateMutation.mutateAsync({ id: mode.node.id, payload: { nombre: trimmed, padre_id: padreId } })
      } else {
        await createMutation.mutateAsync({ nombre: trimmed, padre_id: padreId })
      }
      closeModal()
    } catch (err) {
      const mapped = mapCategoryError(err)
      setFormError(mapped.form)
      setFieldError(mapped.field)
    }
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

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Categorías</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná la jerarquía de categorías del catálogo.</p>
        </div>
        <Button onClick={() => openCreate(null)}>Nueva categoría</Button>
      </div>

      {actionError && !deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
        {isLoading ? <p className="text-sm text-slate-600">Cargando categorías...</p> : null}
        {isError ? (
          <p role="alert" className="text-sm text-red-700">No se pudieron cargar las categorías.</p>
        ) : null}
        {!isLoading && !isError ? (
          <CategoryTree
            nodes={categories}
            onEdit={openEdit}
            onDelete={(node) => { setActionError(null); setDeleteTarget(node) }}
            onAddChild={(node) => openCreate(node.id)}
          />
        ) : null}
      </div>

      <Modal
        isOpen={mode !== null}
        onClose={closeModal}
        title={mode?.kind === 'edit' ? 'Editar categoría' : 'Nueva categoría'}
      >
        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          ) : null}
          <Input
            label="Nombre"
            name="nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={fieldError ?? undefined}
            required
          />
          <CategorySelect
            id="categoria-padre"
            name="padre_id"
            label="Categoría padre"
            value={padreId}
            onChange={setPadreId}
            categories={parentOptions}
            includeEmptyOption
            emptyOptionLabel="Sin categoría padre (raíz)"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={closeModal}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSaving}>
              {mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear categoría'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar categoría"
      >
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar la categoría <span className="font-medium">{deleteTarget?.nombre}</span>?
        </p>
        {actionError && deleteTarget ? (
          <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {actionError}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancelar
          </Button>
          <Button type="button" variant="danger" loading={deleteMutation.isPending} onClick={() => void confirmDelete()}>
            Eliminar
          </Button>
        </div>
      </Modal>
    </section>
  )
}
