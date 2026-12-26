import type { Ingredient } from '@/features/ingredients'
import type { CategoryOption } from '@/shared/lib'
import { Button, Input } from '@/shared/ui'

import type { ProductFormState, ProductModalMode } from '../model/use-gestion-productos-controller'

export interface ProductFormProps {
  mode: Exclude<ProductModalMode, null>
  form: ProductFormState
  formError: string | null
  fieldError: string | null
  editDetailLoading: boolean
  editDetailError: boolean
  canSubmit: boolean
  isSaving: boolean
  categoryOptions: CategoryOption[]
  ingredientOptions: Ingredient[]
  onFieldChange: <K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) => void
  onToggleCategory: (categoryId: number) => void
  onSetPrincipalCategory: (categoryId: number) => void
  onToggleIngredient: (ingredientId: number) => void
  onToggleIngredientRemovable: (ingredientId: number) => void
  onSubmit: (event: React.FormEvent) => void
  onCancel: () => void
}

export function ProductForm({
  mode,
  form,
  formError,
  fieldError,
  editDetailLoading,
  editDetailError,
  canSubmit,
  isSaving,
  categoryOptions,
  ingredientOptions,
  onFieldChange,
  onToggleCategory,
  onSetPrincipalCategory,
  onToggleIngredient,
  onToggleIngredientRemovable,
  onSubmit,
  onCancel,
}: ProductFormProps) {
  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
      {formError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p> : null}
      {fieldError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{fieldError}</p> : null}
      {editDetailLoading ? <p className="text-sm text-slate-600">Cargando producto...</p> : null}
      {editDetailError ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          No se pudo cargar el detalle del producto.
        </p>
      ) : null}
      <Input label="Nombre" name="nombre" value={form.nombre} onChange={(e) => onFieldChange('nombre', e.target.value)} required />
      <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
        Descripción
        <textarea
          name="descripcion"
          value={form.descripcion}
          onChange={(e) => onFieldChange('descripcion', e.target.value)}
          required
          rows={3}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        />
      </label>
      <Input label="URL de imagen" name="imagen_url" value={form.imagen_url} onChange={(e) => onFieldChange('imagen_url', e.target.value)} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Precio base" name="precio_base" type="number" min="0.01" step="0.01" value={form.precio_base} onChange={(e) => onFieldChange('precio_base', e.target.value)} required />
        {mode.kind !== 'edit' ? (
          <Input label="Stock inicial" name="stock_cantidad" type="number" min="0" step="1" value={form.stock_cantidad} onChange={(e) => onFieldChange('stock_cantidad', e.target.value)} required />
        ) : (
          <div className="flex flex-col gap-1 text-sm text-slate-700">
            <span className="font-medium text-slate-800">Stock</span>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">Se gestiona desde Stock.</span>
          </div>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" checked={form.disponible} onChange={(e) => onFieldChange('disponible', e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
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
                  <input type="checkbox" checked={Boolean(selected)} onChange={() => onToggleCategory(category.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                  <span>{category.label}</span>
                </label>
                {selected ? (
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input type="radio" name="principal-category" checked={selected.es_principal} onChange={() => onSetPrincipalCategory(category.id)} />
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
                  <input type="checkbox" checked={Boolean(selected)} onChange={() => onToggleIngredient(ingredient.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                  <span>{ingredient.nombre}{ingredient.es_alergeno ? ' (alérgeno)' : ''}</span>
                </label>
                {selected ? (
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input type="checkbox" checked={selected.es_removible} onChange={() => onToggleIngredientRemovable(ingredient.id)} />
                    Removible
                  </label>
                ) : null}
              </div>
            )
          })}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" loading={isSaving} disabled={isSaving || !canSubmit}>
          {mode.kind === 'edit' ? 'Guardar cambios' : 'Crear producto'}
        </Button>
      </div>
    </form>
  )
}
