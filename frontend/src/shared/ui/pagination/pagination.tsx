import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '../button'

export interface PaginationProps {
  total: number
  skip: number
  limit: number
  onPageChange: (nextSkip: number) => void
  itemLabel?: string
  disabled?: boolean
}

export function Pagination({
  total,
  skip,
  limit,
  onPageChange,
  itemLabel = 'resultados',
  disabled = false,
}: PaginationProps) {
  const canPrev = skip > 0
  const canNext = skip + limit < total

  return (
    <nav
      aria-label="Paginación"
      className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted"
    >
      <p>
        Total: {total} {itemLabel}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || !canPrev}
          onClick={() => onPageChange(Math.max(0, skip - limit))}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Anterior
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || !canNext}
          onClick={() => onPageChange(skip + limit)}
        >
          Siguiente
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
