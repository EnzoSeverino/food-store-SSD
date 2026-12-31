import { LayoutGrid } from 'lucide-react'

import type { CategoryTreeNode } from '@/features/categories'
import { cn } from '@/shared/lib'

export interface CategoryChipsProps {
  rootCategories: CategoryTreeNode[]
  selectedCategoria: number | ''
  onSelect: (categoria: number | '') => void
}

export function CategoryChips({ rootCategories, selectedCategoria, onSelect }: CategoryChipsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2.5"
      role="group"
      aria-label="Categorías principales"
    >
      <button
        type="button"
        aria-pressed={selectedCategoria === ''}
        onClick={() => onSelect('')}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          selectedCategoria === ''
            ? 'border-brand-600 bg-brand-600 text-white'
            : 'border-border bg-surface text-ink hover:bg-surface-muted',
        )}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
        Todos
      </button>

      {rootCategories.map((rootCategory) => {
        const isActive = selectedCategoria === rootCategory.id
        return (
          <button
            key={rootCategory.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(rootCategory.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              isActive
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-border bg-surface text-ink hover:bg-surface-muted',
            )}
          >
            {rootCategory.nombre}
          </button>
        )
      })}
    </div>
  )
}
