import { UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'

import type { Ingredient } from '@/features/ingredients'
import type { CategoryOption } from '@/shared/lib'
import { Alert, Button, Checkbox, Input, Skeleton, Textarea } from '@/shared/ui'

import type { ProductFormState, ProductModalMode } from '../model/use-gestion-productos-controller'
import { CategoryCheckboxList } from './CategoryCheckboxList'
import { IngredientPickerFieldset } from './IngredientPickerFieldset'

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
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)

  const trimmedImageUrl = form.imagen_url.trim()
  const showPreview = isPreviewableUrl(trimmedImageUrl) && failedPreviewUrl !== trimmedImageUrl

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

      <CategoryCheckboxList
        categoryOptions={categoryOptions}
        selectedCategories={form.categorias}
        onToggleCategory={onToggleCategory}
        onSetPrincipalCategory={onSetPrincipalCategory}
      />

      <IngredientPickerFieldset
        ingredientOptions={ingredientOptions}
        selectedIngredients={form.ingredientes}
        ingredientsTotal={ingredientsTotal}
        hasMoreIngredients={hasMoreIngredients}
        isLoadingMoreIngredients={isLoadingMoreIngredients}
        onLoadMoreIngredients={onLoadMoreIngredients}
        onToggleIngredient={onToggleIngredient}
        onToggleIngredientRemovable={onToggleIngredientRemovable}
      />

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
