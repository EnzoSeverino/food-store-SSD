import type { CatalogAllergen } from '@/shared/api'
import { cn, type CategoryOption } from '@/shared/lib'
import { Alert, Button, Input, Select } from '@/shared/ui'

export interface CatalogFiltersCardProps {
  categoria: number | ''
  categoryOptions: CategoryOption[]
  precioMin: string
  precioMax: string
  hasInvalidRange: boolean
  allergenIngredients: CatalogAllergen[]
  allergensLoading: boolean
  excludedAllergens: number[]
  onCategoriaChange: (value: number | '') => void
  onPrecioMinChange: (value: string) => void
  onPrecioMaxChange: (value: string) => void
  onToggleAllergen: (id: number) => void
  onClearFilters: () => void
}

export function CatalogFiltersCard({
  categoria,
  categoryOptions,
  precioMin,
  precioMax,
  hasInvalidRange,
  allergenIngredients,
  allergensLoading,
  excludedAllergens,
  onCategoriaChange,
  onPrecioMinChange,
  onPrecioMaxChange,
  onToggleAllergen,
  onClearFilters,
}: CatalogFiltersCardProps) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.2fr)_140px_140px_auto]">
        <Select
          id="categoria-filter"
          label="Categoría"
          value={categoria === '' ? '' : String(categoria)}
          onChange={(event) => {
            const raw = event.target.value
            onCategoriaChange(raw === '' ? '' : Number(raw))
          }}
        >
          <option value="">Todas las categorías</option>
          {categoryOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </Select>

        <Input
          label="Precio mín."
          name="precio_min"
          type="number"
          min="0"
          step="0.01"
          value={precioMin}
          onChange={(event) => onPrecioMinChange(event.target.value)}
        />

        <Input
          label="Precio máx."
          name="precio_max"
          type="number"
          min="0"
          step="0.01"
          value={precioMax}
          onChange={(event) => onPrecioMaxChange(event.target.value)}
        />

        <Button
          variant="ghost"
          size="sm"
          onClick={onClearFilters}
          className="h-10 justify-self-start lg:justify-self-auto"
        >
          Limpiar
        </Button>
      </div>

      {hasInvalidRange ? <Alert variant="error">El rango de precios no es válido.</Alert> : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-ink">Excluir alérgenos</legend>
        {allergensLoading ? <p className="text-sm text-ink-subtle">Cargando alérgenos...</p> : null}
        {!allergensLoading && allergenIngredients.length === 0 ? (
          <p className="text-sm text-ink-subtle">No hay alérgenos cargados.</p>
        ) : null}
        {allergenIngredients.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {allergenIngredients.map((ingredient) => {
              const checked = excludedAllergens.includes(ingredient.id)
              return (
                <label
                  key={ingredient.id}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                    checked
                      ? 'border-brand-300 bg-brand-50 text-brand-800'
                      : 'border-border bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleAllergen(ingredient.id)}
                    className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <span>{ingredient.nombre}</span>
                </label>
              )
            })}
          </div>
        ) : null}
      </fieldset>
    </div>
  )
}
