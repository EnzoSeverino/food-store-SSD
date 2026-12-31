import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import type { Ingredient } from '@/features/ingredients'
import type { ProductIngredientLinkPayload } from '@/features/products'
import { Button } from '@/shared/ui'

export interface IngredientPickerFieldsetProps {
  ingredientOptions: Ingredient[]
  selectedIngredients: ProductIngredientLinkPayload[]
  ingredientsTotal?: number
  hasMoreIngredients?: boolean
  isLoadingMoreIngredients?: boolean
  onLoadMoreIngredients?: () => void
  onToggleIngredient: (ingredientId: number) => void
  onToggleIngredientRemovable: (ingredientId: number) => void
}

export function IngredientPickerFieldset({
  ingredientOptions,
  selectedIngredients,
  ingredientsTotal,
  hasMoreIngredients = false,
  isLoadingMoreIngredients = false,
  onLoadMoreIngredients,
  onToggleIngredient,
  onToggleIngredientRemovable,
}: IngredientPickerFieldsetProps) {
  const [ingredientSearch, setIngredientSearch] = useState('')

  const filteredIngredients = useMemo(() => {
    const query = ingredientSearch.trim().toLowerCase()
    if (!query) return ingredientOptions
    return ingredientOptions.filter((ingredient) => ingredient.nombre.toLowerCase().includes(query))
  }, [ingredientOptions, ingredientSearch])

  const totalIngredientsCount = ingredientsTotal ?? ingredientOptions.length

  return (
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
          const selected = selectedIngredients.find((i) => i.ingrediente_id === ingredient.id)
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
  )
}
