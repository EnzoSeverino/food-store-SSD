import { useEffect, useMemo, useRef, useState } from 'react'

import { useCategories } from '@/features/categories'
import { useIngredients } from '@/features/ingredients'
import {
  mapProductError,
  useCreateProduct,
  useDeleteProduct,
  useManagementProduct,
  useManagementProducts,
  useUpdateProduct,
} from '@/features/products'
import type { ManagementProductSummary, ProductCategoryLinkPayload, ProductIngredientLinkPayload } from '@/features/products'
import { Button, Input, Modal, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 10

type Mode = { kind: 'create' } | { kind: 'edit'; product: ManagementProductSummary } | null

interface FormState {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: string
  stock_cantidad: string
  disponible: boolean
  categorias: ProductCategoryLinkPayload[]
  ingredientes: ProductIngredientLinkPayload[]
}

const EMPTY_FORM: FormState = {
  nombre: '',
  descripcion: '',
  imagen_url: '',
  precio_base: '',
  stock_cantidad: '0',
  disponible: true,
  categorias: [],
  ingredientes: [],
}

function toFormState(product?: {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  disponible: boolean
  stock_cantidad?: number
  categorias?: Array<{ id: number; es_principal: boolean }>
  ingredientes?: Array<{ id: number; es_removible: boolean }>
}): FormState {
  if (!product) return EMPTY_FORM
  return {
    nombre: product.nombre,
    descripcion: product.descripcion,
    imagen_url: product.imagen_url,
    precio_base: String(product.precio_base),
    stock_cantidad: String(product.stock_cantidad ?? 0),
    disponible: product.disponible,
    categorias: (product.categorias ?? []).map((c) => ({ categoria_id: c.id, es_principal: c.es_principal })),
    ingredientes: (product.ingredientes ?? []).map((i) => ({ ingrediente_id: i.id, es_removible: i.es_removible })),
  }
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(value)
}

function flattenCategories(nodes: Array<{ id: number; nombre: string; subcategories: any[] }>, depth = 0): Array<{ id: number; label: string }> {
  const out: Array<{ id: number; label: string }> = []
  for (const node of nodes) {
    out.push({ id: node.id, label: `${'\u00A0\u00A0'.repeat(depth)}${depth > 0 ? '- ' : ''}${node.nombre}` })
    if (node.subcategories?.length) out.push(...flattenCategories(node.subcategories, depth + 1))
  }
  return out
}

export function GestionProductosPage() {
  const [skip, setSkip] = useState(0)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const [mode, setMode] = useState<Mode>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [isFormDirty, setIsFormDirty] = useState(false)
  const hydratedEditProductIdRef = useRef<number | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ManagementProductSummary | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(handle)
  }, [search])

  useEffect(() => {
    setSkip(0)
  }, [debouncedSearch, includeDeleted])

  const { data, isLoading, isError } = useManagementProducts({
    skip,
    limit: PAGE_SIZE,
    busqueda: debouncedSearch || undefined,
    incluir_eliminados: includeDeleted,
  })
  const categoriesQuery = useCategories()
  const ingredientsQuery = useIngredients({ skip: 0, limit: 100 })

  const editDetailQuery = useManagementProduct(mode?.kind === 'edit' ? mode.product.id : 0, true)
  useEffect(() => {
    if (
      mode?.kind === 'edit' &&
      editDetailQuery.data &&
      editDetailQuery.data.id === mode.product.id &&
      !isFormDirty &&
      hydratedEditProductIdRef.current !== mode.product.id
    ) {
      hydratedEditProductIdRef.current = mode.product.id
      setForm(toFormState(editDetailQuery.data))
    }
  }, [mode, editDetailQuery.data, isFormDirty])

  const createMutation = useCreateProduct()
  const updateMutation = useUpdateProduct()
  const deleteMutation = useDeleteProduct()

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total
  const categoryOptions = useMemo(() => flattenCategories((categoriesQuery.data ?? []) as any), [categoriesQuery.data])
  const ingredientOptions = ingredientsQuery.data?.items ?? []

  function openCreate() {
    setMode({ kind: 'create' })
    setForm(EMPTY_FORM)
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function openEdit(product: ManagementProductSummary) {
    setMode({ kind: 'edit', product })
    setForm(toFormState(product))
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function closeModal() {
    setMode(null)
    setForm(EMPTY_FORM)
    setIsFormDirty(false)
    hydratedEditProductIdRef.current = null
    setFormError(null)
    setFieldError(null)
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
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
        categorias: [...current.categorias, { categoria_id: categoryId, es_principal: current.categorias.length === 0 }],
      }
    })
  }

  function setPrincipalCategory(categoryId: number) {
    setIsFormDirty(true)
    setForm((current) => ({
      ...current,
      categorias: current.categorias.map((c) => ({ ...c, es_principal: c.categoria_id === categoryId })),
    }))
  }

  function toggleIngredient(ingredientId: number) {
    setIsFormDirty(true)
    setForm((current) => {
      const exists = current.ingredientes.find((i) => i.ingrediente_id === ingredientId)
      if (exists) {
        return { ...current, ingredientes: current.ingredientes.filter((i) => i.ingrediente_id !== ingredientId) }
      }
      return { ...current, ingredientes: [...current.ingredientes, { ingrediente_id: ingredientId, es_removible: true }] }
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
    if (!Number.isFinite(precio) || precio <= 0) return setFieldError('El precio debe ser mayor a 0.')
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

  async function confirmDelete() {
    if (!deleteTarget) return
    setActionError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
      if (items.length === 1 && skip > 0) setSkip(Math.max(0, skip - PAGE_SIZE))
    } catch (err) {
      const mapped = mapProductError(err)
      setActionError(mapped.form ?? mapped.field)
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Productos</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná el catálogo de productos, sus categorías e ingredientes.</p>
        </div>
        <Button onClick={openCreate}>Nuevo producto</Button>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <div className="min-w-[16rem] flex-1">
          <Input
            label="Buscar"
            name="busqueda"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nombre del producto"
          />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => setIncludeDeleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Incluir eliminados
        </label>
      </div>

      {actionError && !deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {isLoading ? <div className="p-4"><Skeleton className="h-10 w-full" /></div> : null}
        {isError ? <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los productos.</p> : null}
        {!isLoading && !isError && items.length === 0 ? <p className="p-4 text-sm text-slate-600">No hay productos.</p> : null}
        {!isLoading && !isError && items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Nombre</th>
                  <th className="px-4 py-3 font-medium">Precio</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((product) => (
                  <tr key={product.id} className={product.deleted_at ? 'bg-slate-50 text-slate-500' : ''}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{product.nombre}</div>
                      <div className="max-w-md truncate text-xs text-slate-500">{product.descripcion}</div>
                    </td>
                    <td className="px-4 py-3">{formatPrice(product.precio_base)}</td>
                    <td className="px-4 py-3">{product.stock_cantidad}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${product.disponible ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                          {product.disponible ? 'Disponible' : 'No disponible'}
                        </span>
                        {product.deleted_at ? (
                          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Eliminado</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(product)} aria-label={`Editar ${product.nombre}`} disabled={Boolean(product.deleted_at)}>
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => { setActionError(null); setDeleteTarget(product) }}
                          aria-label={`Eliminar ${product.nombre}`}
                          disabled={Boolean(product.deleted_at)}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>{total === 0 ? '0 resultados' : `Mostrando ${skip + 1}-${Math.min(skip + items.length, total)} de ${total}`}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!canPrev} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>Anterior</Button>
          <Button size="sm" variant="secondary" disabled={!canNext} onClick={() => setSkip(skip + PAGE_SIZE)}>Siguiente</Button>
        </div>
      </div>

      <Modal
        isOpen={mode !== null}
        onClose={closeModal}
        title={mode?.kind === 'edit' ? 'Editar producto' : 'Nuevo producto'}
        size="lg"
      >
        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
          {formError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p> : null}
          {fieldError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{fieldError}</p> : null}
          {mode?.kind === 'edit' && editDetailQuery.isLoading ? <p className="text-sm text-slate-600">Cargando producto...</p> : null}
          {mode?.kind === 'edit' && editDetailQuery.isError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              No se pudo cargar el detalle del producto.
            </p>
          ) : null}
          <Input label="Nombre" name="nombre" value={form.nombre} onChange={(e) => setField('nombre', e.target.value)} required />
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
            Descripción
            <textarea
              name="descripcion"
              value={form.descripcion}
              onChange={(e) => setField('descripcion', e.target.value)}
              required
              rows={3}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            />
          </label>
          <Input label="URL de imagen" name="imagen_url" value={form.imagen_url} onChange={(e) => setField('imagen_url', e.target.value)} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Precio base" name="precio_base" type="number" min="0.01" step="0.01" value={form.precio_base} onChange={(e) => setField('precio_base', e.target.value)} required />
            {mode?.kind !== 'edit' ? (
              <Input label="Stock inicial" name="stock_cantidad" type="number" min="0" step="1" value={form.stock_cantidad} onChange={(e) => setField('stock_cantidad', e.target.value)} required />
            ) : (
              <div className="flex flex-col gap-1 text-sm text-slate-700">
                <span className="font-medium text-slate-800">Stock</span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">Se gestiona desde Stock.</span>
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={form.disponible} onChange={(e) => setField('disponible', e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
            Disponible
          </label>

          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-800">Categorías</legend>
            <div className="max-h-44 space-y-2 overflow-auto">
              {categoryOptions.length === 0 ? <p className="text-sm text-slate-500">No hay categorías.</p> : null}
              {categoryOptions.map((category) => {
                const selected = form.categorias.find((c) => c.categoria_id === category.id)
                return (
                  <div key={category.id} className="flex items-center justify-between gap-3 text-sm">
                    <label className="flex items-center gap-2 text-slate-700">
                      <input type="checkbox" checked={Boolean(selected)} onChange={() => toggleCategory(category.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      <span>{category.label}</span>
                    </label>
                    {selected ? (
                      <label className="flex items-center gap-1 text-xs text-slate-600">
                        <input type="radio" name="principal-category" checked={selected.es_principal} onChange={() => setPrincipalCategory(category.id)} />
                        Principal
                      </label>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </fieldset>

          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-800">Ingredientes</legend>
            <div className="max-h-44 space-y-2 overflow-auto">
              {ingredientOptions.length === 0 ? <p className="text-sm text-slate-500">No hay ingredientes.</p> : null}
              {ingredientOptions.map((ingredient) => {
                const selected = form.ingredientes.find((i) => i.ingrediente_id === ingredient.id)
                return (
                  <div key={ingredient.id} className="flex items-center justify-between gap-3 text-sm">
                    <label className="flex items-center gap-2 text-slate-700">
                      <input type="checkbox" checked={Boolean(selected)} onChange={() => toggleIngredient(ingredient.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      <span>{ingredient.nombre}{ingredient.es_alergeno ? ' (alérgeno)' : ''}</span>
                    </label>
                    {selected ? (
                      <label className="flex items-center gap-1 text-xs text-slate-600">
                        <input type="checkbox" checked={selected.es_removible} onChange={() => toggleIngredientRemovable(ingredient.id)} />
                        Removible
                      </label>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={closeModal}>Cancelar</Button>
            <Button
              type="submit"
              loading={isSaving}
              disabled={isSaving || (mode?.kind === 'edit' && !editDetailQuery.isSuccess)}
            >
              {mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear producto'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={deleteTarget !== null} onClose={() => setDeleteTarget(null)} title="Eliminar producto">
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar el producto <span className="font-medium">{deleteTarget?.nombre}</span>?
        </p>
        {actionError && deleteTarget ? <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
          <Button type="button" variant="danger" loading={deleteMutation.isPending} onClick={() => void confirmDelete()}>Eliminar</Button>
        </div>
      </Modal>
    </section>
  )
}
