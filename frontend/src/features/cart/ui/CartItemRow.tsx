import { Minus, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { useEffect, useState, type ChangeEvent } from 'react'

import { formatPrice } from '@/shared/lib'
import { formatCartExclusions, lineSubtotal, type CartItem } from '@/shared/stores/cart-store'

import { removeLine, updateLineQuantity } from '../model/use-cart'

export interface CartItemRowProps {
  item: CartItem
}

export function CartItemRow({ item }: CartItemRowProps) {
  const [draftQuantity, setDraftQuantity] = useState(String(item.cantidad))

  useEffect(() => {
    setDraftQuantity(String(item.cantidad))
  }, [item.cantidad])

  const handleQuantityChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    setDraftQuantity(value)

    if (value.trim() === '') {
      return
    }

    const parsed = Number(value)

    if (Number.isInteger(parsed)) {
      updateLineQuantity(item, parsed)
    }
  }

  const handleQuantityBlur = () => {
    setDraftQuantity(String(item.cantidad))
  }

  const exclusions = formatCartExclusions(item.personalizacion)

  return (
    <li className="rounded-xl border border-border bg-surface p-4 shadow-xs">
      <div className="flex items-start gap-4">
        {item.producto.imagenUrl ? (
          <img
            src={item.producto.imagenUrl}
            alt={item.producto.nombre}
            className="h-16 w-20 shrink-0 rounded-lg border border-border bg-surface-muted object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-16 w-20 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-ink-subtle"
          >
            <UtensilsCrossed className="size-5" aria-hidden="true" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-base font-semibold leading-snug text-ink">
                {item.producto.nombre}
              </p>
              <p className="mt-1 text-sm tabular-nums text-ink-muted">
                Precio unitario: {formatPrice(item.producto.precio)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => removeLine(item)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm text-ink-muted transition-colors hover:bg-danger-50 hover:text-danger-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Eliminar
            </button>
          </div>

          {exclusions.length > 0 ? (
            <p className="mt-1.5 text-xs text-ink-muted">Exclusiones: {exclusions.join(', ')}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-surface">
              <button
                type="button"
                aria-label={`Disminuir cantidad de ${item.producto.nombre}`}
                disabled={item.cantidad <= 1}
                onClick={() => updateLineQuantity(item, item.cantidad - 1)}
                className="flex size-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <Minus className="size-3.5" aria-hidden="true" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                aria-label={`Cantidad de ${item.producto.nombre}`}
                value={draftQuantity}
                onChange={handleQuantityChange}
                onBlur={handleQuantityBlur}
                className="h-8 w-14 border-x border-border bg-surface px-1.5 text-center text-sm font-medium tabular-nums text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              />
              <button
                type="button"
                aria-label={`Aumentar cantidad de ${item.producto.nombre}`}
                onClick={() => updateLineQuantity(item, item.cantidad + 1)}
                className="flex size-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm font-semibold tabular-nums text-ink">
              Subtotal: {formatPrice(lineSubtotal(item))}
            </p>
          </div>
        </div>
      </div>
    </li>
  )
}
