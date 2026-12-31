import { Minus, Plus } from 'lucide-react'

import type { ManagementProductSummary } from '@/features/products'
import { cn } from '@/shared/lib'
import {
  Alert,
  Badge,
  Button,
  Input,
  ProductThumbnail,
  Select,
  TableCell,
  TableRow,
} from '@/shared/ui'

import type { StockMode } from '../model/use-gestion-stock-controller'

export interface StockTableRowProps {
  product: ManagementProductSummary
  isBusy: boolean
  mode: StockMode
  amount: string
  error: string | null | undefined
  onQuickStep: (delta: -1 | 1) => void
  onToggleAvailability: () => void
  onModeChange: (mode: StockMode) => void
  onAmountChange: (amount: string) => void
  onAdjust: () => void
}

export function StockTableRow({
  product,
  isBusy,
  mode,
  amount,
  error,
  onQuickStep,
  onToggleAvailability,
  onModeChange,
  onAmountChange,
  onAdjust,
}: StockTableRowProps) {
  const isDeleted = Boolean(product.deleted_at)
  const disabled = isDeleted || isBusy
  const isOutOfStock = product.stock_cantidad <= 0

  return (
    <TableRow className={cn(isDeleted && 'bg-surface-muted/60 text-ink-muted')}>
      <TableCell>
        <div className="flex items-center gap-3">
          <ProductThumbnail src={product.imagen_url} name={product.nombre} />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate font-medium text-ink">{product.nombre}</span>
            {isDeleted ? (
              <Badge variant="error" className="w-fit">
                Eliminado
              </Badge>
            ) : null}
          </div>
        </div>
      </TableCell>

      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'font-semibold tabular-nums',
              isOutOfStock ? 'text-danger-700' : 'text-ink',
            )}
          >
            {product.stock_cantidad}
          </span>
          {isOutOfStock ? <Badge variant="error">Sin stock</Badge> : null}
        </div>
      </TableCell>

      <TableCell>
        <div className="inline-flex items-center overflow-hidden rounded-lg border border-border-strong bg-surface">
          <button
            type="button"
            disabled={disabled || isOutOfStock}
            onClick={() => onQuickStep(-1)}
            aria-label={`Restar 1 al stock de ${product.nombre}`}
            className="inline-flex h-8 w-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="size-3.5" aria-hidden="true" />
          </button>
          <span
            aria-hidden="true"
            className="border-x border-border px-2 font-mono text-xs font-medium text-ink-subtle"
          >
            ±1
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onQuickStep(1)}
            aria-label={`Sumar 1 al stock de ${product.nombre}`}
            className="inline-flex h-8 w-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </TableCell>

      <TableCell>
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant={product.disponible ? 'success' : 'neutral'}>
            {product.disponible ? 'Disponible' : 'No disponible'}
          </Badge>
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={onToggleAvailability}
            aria-label={`Cambiar disponibilidad de ${product.nombre}`}
          >
            {product.disponible ? 'Deshabilitar' : 'Habilitar'}
          </Button>
        </div>
      </TableCell>

      <TableCell>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <Select
              label="Modo"
              value={mode}
              onChange={(e) => onModeChange(e.target.value as StockMode)}
              disabled={disabled}
              aria-label={`Modo de ajuste para ${product.nombre}`}
            >
              <option value="incremento">Incremento</option>
              <option value="absoluto">Absoluto</option>
            </Select>
          </div>
          <div className="w-24">
            <Input
              label="Cantidad"
              name={`cantidad-${product.id}`}
              type="number"
              step="1"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              disabled={disabled}
            />
          </div>
          <Button
            size="sm"
            disabled={disabled}
            loading={isBusy}
            onClick={onAdjust}
            aria-label={`Aplicar ajuste de stock para ${product.nombre}`}
          >
            Aplicar
          </Button>
        </div>
        {error ? (
          <Alert variant="error" className="mt-2">
            {error}
          </Alert>
        ) : null}
      </TableCell>
    </TableRow>
  )
}
