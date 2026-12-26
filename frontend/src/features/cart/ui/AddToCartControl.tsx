import type { ChangeEvent } from 'react'

import type { PublicProductDetail } from '@/shared/api'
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
          <legend className="text-sm font-medium text-slate-800">Excluir ingredientes</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {removableIngredients.map((ingredient) => (
              <label
                key={ingredient.id}
                className="inline-flex items-center gap-2 text-sm text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={excluded.includes(ingredient.id)}
                  onChange={() => toggleExclusion(ingredient.id)}
                  className="size-4 rounded border-slate-300 text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                />
                {ingredient.nombre}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-slate-500">Este producto no admite exclusiones de ingredientes.</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={!canAdd} onClick={handleAdd}>
          Agregar al carrito
        </Button>
        {!canAdd ? (
          <p className="text-sm text-slate-600">No se puede agregar un producto no disponible o sin stock.</p>
        ) : null}
      </div>
    </div>
  )
}
