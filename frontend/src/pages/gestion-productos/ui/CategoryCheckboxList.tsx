import type { ProductCategoryLinkPayload } from '@/features/products'
import type { CategoryOption } from '@/shared/lib'
import { Badge } from '@/shared/ui'

export interface CategoryCheckboxListProps {
  categoryOptions: CategoryOption[]
  selectedCategories: ProductCategoryLinkPayload[]
  onToggleCategory: (categoryId: number) => void
  onSetPrincipalCategory: (categoryId: number) => void
}

export function CategoryCheckboxList({
  categoryOptions,
  selectedCategories,
  onToggleCategory,
  onSetPrincipalCategory,
}: CategoryCheckboxListProps) {
  return (
    <fieldset className="rounded-xl border border-border bg-surface p-3.5">
      <legend className="px-1.5 text-sm font-semibold text-ink">Categorías</legend>
      <div className="max-h-44 space-y-2 overflow-auto">
        {categoryOptions.length === 0 ? (
          <p className="text-sm text-ink-subtle">No hay categorías.</p>
        ) : null}
        {categoryOptions.map((category) => {
          const selected = selectedCategories.find((c) => c.categoria_id === category.id)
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
  )
}
