import { ShoppingCart } from 'lucide-react'
import type { ChangeEvent } from 'react'

import type { PublicProductDetail } from '@/shared/api'
import { cn } from '@/shared/lib'
import { Button, Input } from '@/shared/ui'

import { useAddToCart } from '../model/use-add-to-cart'

export interface AddToCartControlProps {
  product: PublicProductDetail
}

export function AddToCartControl({ product }: AddToCartControlProps) {
  const {
    quantity,
    setQuantity,
    excluded,
    quantityError,
    removableIngredients,
    canAdd,
    toggleExclusion,
    handleAdd,
  } = useAddToCart(product)

  return (
    <div className="space-y-4">
      <div className="max-w-40">
        <Input
          label="Cantidad"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={quantity}
          error={quantityError ?? undefined}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setQuantity(event.target.value)}
        />
      </div>

      {removableIngredients.length > 0 ? (
        <fieldset>
          <legend className="text-sm font-medium text-ink">Excluir ingredientes</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {removableIngredients.map((ingredient) => {
              const checked = excluded.includes(ingredient.id)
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
                    onChange={() => toggleExclusion(ingredient.id)}
                    className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <span>{ingredient.nombre}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-ink-subtle">
          Este producto no admite exclusiones de ingredientes.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={!canAdd} onClick={handleAdd}>
          <ShoppingCart className="size-4" aria-hidden="true" />
          Agregar al carrito
        </Button>
        {!canAdd ? (
          <p className="text-sm text-ink-muted">
            No se puede agregar un producto no disponible o sin stock.
          </p>
        ) : null}
      </div>
    </div>
  )
}
