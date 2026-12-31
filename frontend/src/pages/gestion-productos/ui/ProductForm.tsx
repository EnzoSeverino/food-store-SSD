import { Search, UtensilsCrossed } from 'lucide-react'
import { useMemo, useState } from 'react'

import type { Ingredient } from '@/features/ingredients'
import type { CategoryOption } from '@/shared/lib'
import { Alert, Badge, Button, Checkbox, Input, Skeleton, Textarea } from '@/shared/ui'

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
  ingredientsTotal?: number
  hasMoreIngredients?: boolean
  isLoadingMoreIngredients?: boolean
  onLoadMoreIngredients?: () => void
  onFieldChange: <K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) => void
  onToggleCategory: (categoryId: number) => void
  onSetPrincipalCategory: (categoryId: number) => void
  onToggleIngredient: (ingredientId: number) => void
  onToggleIngredientRemovable: (ingredientId: number) => void
  onSubmit: (event: React.FormEvent) => void
  onCancel: () => void
}

function isPreviewableUrl(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('http://') || trimmed.startsWith('https://')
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
  ingredientsTotal,
  hasMoreIngredients = false,
  isLoadingMoreIngredients = false,
  onLoadMoreIngredients,
  onFieldChange,
  onToggleCategory,
  onSetPrincipalCategory,
  onToggleIngredient,
  onToggleIngredientRemovable,
  onSubmit,
  onCancel,
}: ProductFormProps) {
  const [ingredientSearch, setIngredientSearch] = useState('')
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)

  const filteredIngredients = useMemo(() => {
    const query = ingredientSearch.trim().toLowerCase()
    if (!query) return ingredientOptions
    return ingredientOptions.filter((ingredient) => ingredient.nombre.toLowerCase().includes(query))
  }, [ingredientOptions, ingredientSearch])

  const trimmedImageUrl = form.imagen_url.trim()
  const showPreview = isPreviewableUrl(trimmedImageUrl) && failedPreviewUrl !== trimmedImageUrl
  const totalIngredientsCount = ingredientsTotal ?? ingredientOptions.length

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}
      {fieldError ? <Alert variant="error">{fieldError}</Alert> : null}
      {editDetailLoading ? (
        <div
          aria-busy="true"
          className="space-y-2 rounded-lg border border-border bg-surface-muted/40 p-3"
        >
          <p role="status" className="text-sm text-ink-muted">
            Cargando producto...
          </p>
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : null}
      {editDetailError ? (
        <Alert variant="error">No se pudo cargar el detalle del producto.</Alert>
      ) : null}

      <Input
        label="Nombre"
        name="nombre"
        value={form.nombre}
        onChange={(e) => onFieldChange('nombre', e.target.value)}
        required
      />

      <Textarea
        label="Descripción"
        name="descripcion"
        value={form.descripcion}
        onChange={(e) => onFieldChange('descripcion', e.target.value)}
        required
        rows={3}
      />

      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <Input
            label="URL de imagen"
            name="imagen_url"
            value={form.imagen_url}
            onChange={(e) => onFieldChange('imagen_url', e.target.value)}
            required
          />
        </div>
        <div
          className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted text-ink-subtle"
          aria-hidden="true"
        >
          {showPreview ? (
            <img
              src={trimmedImageUrl}
              alt=""
              className="size-full object-cover"
              onError={() => setFailedPreviewUrl(trimmedImageUrl)}
            />
          ) : (
            <UtensilsCrossed className="size-4" />
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Precio base"
          name="precio_base"
          type="number"
          min="0.01"
          step="0.01"
          value={form.precio_base}
          onChange={(e) => onFieldChange('precio_base', e.target.value)}
          required
        />
        {mode.kind !== 'edit' ? (
          <Input
            label="Stock inicial"
            name="stock_cantidad"
            type="number"
            min="0"
            step="1"
            value={form.stock_cantidad}
            onChange={(e) => onFieldChange('stock_cantidad', e.target.value)}
            required
          />
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-ink">Stock</span>
            <span className="flex h-10 items-center rounded-lg border border-border bg-surface-muted px-3 text-ink-muted">
              Se gestiona desde Stock.
            </span>
          </div>
        )}
      </div>

      <Checkbox
        label="Disponible"
        checked={form.disponible}
        onChange={(e) => onFieldChange('disponible', e.target.checked)}
      />

      <fieldset className="rounded-xl border border-border bg-surface p-3.5">
        <legend className="px-1.5 text-sm font-semibold text-ink">Categorías</legend>
        <div className="max-h-44 space-y-2 overflow-auto">
          {categoryOptions.length === 0 ? (
            <p className="text-sm text-ink-subtle">No hay categorías.</p>
          ) : null}
          {categoryOptions.map((category) => {
            const selected = form.categorias.find((c) => c.categoria_id === category.id)
            return (
              <div
                key={category.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm sm:gap-3"
              >
                <label className="flex cursor-pointer items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={Boolean(selected)}
                    onChange={() => onToggleCategory(category.id)}
                    className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <span>{category.label}</span>
                </label>
                {selected ? (
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="radio"
                      name="principal-category"
                      checked={selected.es_principal}
                      onChange={() => onSetPrincipalCategory(category.id)}
                      className="size-3.5 border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    />
                    <span>Principal</span>
                    {selected.es_principal ? (
                      <Badge variant="brand" aria-hidden="true">
                        Principal
                      </Badge>
                    ) : null}
                  </label>
                ) : null}
              </div>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="rounded-xl border border-border bg-surface p-3.5">
        <legend className="px-1.5 text-sm font-semibold text-ink">Ingredientes</legend>

        <div className="relative mb-3">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar ingrediente"
            value={ingredientSearch}
            onChange={(e) => setIngredientSearch(e.target.value)}
            placeholder="Filtrar ingredientes..."
            className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          />
        </div>

        <div className="max-h-44 space-y-2 overflow-auto">
          {ingredientOptions.length === 0 ? (
            <p className="text-sm text-ink-subtle">No hay ingredientes.</p>
          ) : null}
          {ingredientOptions.length > 0 && filteredIngredients.length === 0 ? (
            <p className="text-sm text-ink-subtle">
              No hay ingredientes que coincidan con la búsqueda.
            </p>
          ) : null}
          {filteredIngredients.map((ingredient) => {
            const selected = form.ingredientes.find((i) => i.ingrediente_id === ingredient.id)
            return (
              <div
                key={ingredient.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm sm:gap-3"
              >
                <label className="flex cursor-pointer items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={Boolean(selected)}
                    onChange={() => onToggleIngredient(ingredient.id)}
                    className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <span>
                    {ingredient.nombre}
                    {ingredient.es_alergeno ? ' (alérgeno)' : ''}
                  </span>
                </label>
                {selected ? (
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={selected.es_removible}
                      onChange={() => onToggleIngredientRemovable(ingredient.id)}
                      className="size-3.5 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    />
                    Removible
                  </label>
                ) : null}
              </div>
            )
          })}
        </div>

        {hasMoreIngredients && onLoadMoreIngredients ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-ink-subtle tabular-nums">
              Mostrando {ingredientOptions.length} de {totalIngredientsCount}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={isLoadingMoreIngredients}
              onClick={onLoadMoreIngredients}
            >
              Cargar más ingredientes
            </Button>
          </div>
        ) : null}
      </fieldset>

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={isSaving} disabled={isSaving || !canSubmit}>
          {mode.kind === 'edit' ? 'Guardar cambios' : 'Crear producto'}
        </Button>
      </div>
    </form>
  )
}
