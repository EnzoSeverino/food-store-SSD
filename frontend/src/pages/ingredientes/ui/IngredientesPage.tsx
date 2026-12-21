import { useState } from 'react'

import {
  mapIngredientError,
  useCreateIngredient,
  useDeleteIngredient,
  useIngredients,
  useUpdateIngredient,
} from '@/features/ingredients'
import type { Ingredient } from '@/features/ingredients'
import { Button, Input, Modal } from '@/shared/ui'

const PAGE_SIZE = 10

type Mode = { kind: 'create' } | { kind: 'edit'; ingredient: Ingredient } | null
type AllergenFilter = 'all' | 'true' | 'false'

function toFilterValue(value: AllergenFilter): boolean | undefined {
  if (value === 'all') return undefined
  return value === 'true'
}

export function IngredientesPage() {
  const [skip, setSkip] = useState(0)
  const [filter, setFilter] = useState<AllergenFilter>('all')
  const { data, isLoading, isError } = useIngredients({
    skip,
    limit: PAGE_SIZE,
    es_alergeno: toFilterValue(filter),
  })

  const createMutation = useCreateIngredient()
  const updateMutation = useUpdateIngredient()
  const deleteMutation = useDeleteIngredient()

  const [mode, setMode] = useState<Mode>(null)
  const [nombre, setNombre] = useState('')
  const [esAlergeno, setEsAlergeno] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total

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

  async function confirmDelete() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
      if (items.length === 1 && skip > 0) {
        setSkip(Math.max(0, skip - PAGE_SIZE))
      }
    } catch (err) {
      const mapped = mapIngredientError(err)
      setActionError(mapped.form ?? mapped.field)
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Ingredientes</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná los ingredientes y marcá cuáles son alérgenos.</p>
        </div>
        <Button onClick={openCreate}>Nuevo ingrediente</Button>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <label htmlFor="alergenos-filter" className="text-sm font-medium text-slate-700">
          Filtro
        </label>
        <select
          id="alergenos-filter"
          value={filter}
          onChange={(e) => handleFilterChange(e.target.value as AllergenFilter)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <option value="all">Todos</option>
          <option value="true">Solo alérgenos</option>
          <option value="false">Sin alérgenos</option>
        </select>
      </div>

      {actionError && !deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {isLoading ? <p className="p-4 text-sm text-slate-600">Cargando ingredientes...</p> : null}
        {isError ? (
          <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los ingredientes.</p>
        ) : null}
        {!isLoading && !isError && items.length === 0 ? (
          <p className="p-4 text-sm text-slate-600">No hay ingredientes todavía.</p>
        ) : null}
        {!isLoading && !isError && items.length > 0 ? (
          <ul className="divide-y divide-slate-200">
            {items.map((ingredient) => (
              <li key={ingredient.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="truncate text-sm font-medium text-slate-900">{ingredient.nombre}</span>
                  {ingredient.es_alergeno ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      Alérgeno
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(ingredient)} aria-label={`Editar ${ingredient.nombre}`}>
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setActionError(null)
                      setDeleteTarget(ingredient)
                    }}
                    aria-label={`Eliminar ${ingredient.nombre}`}
                  >
                    Eliminar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>
          {total === 0 ? '0 resultados' : `Mostrando ${skip + 1}-${Math.min(skip + items.length, total)} de ${total}`}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!canPrev}
            onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
          >
            Anterior
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!canNext}
            onClick={() => setSkip(skip + PAGE_SIZE)}
          >
            Siguiente
          </Button>
        </div>
      </div>

      <Modal
        isOpen={mode !== null}
        onClose={closeModal}
        title={mode?.kind === 'edit' ? 'Editar ingrediente' : 'Nuevo ingrediente'}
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
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={esAlergeno}
              onChange={(e) => setEsAlergeno(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Es alérgeno
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={closeModal}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSaving}>
              {mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear ingrediente'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar ingrediente"
      >
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar el ingrediente <span className="font-medium">{deleteTarget?.nombre}</span>?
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
