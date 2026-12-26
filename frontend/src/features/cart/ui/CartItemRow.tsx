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
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-slate-900">{item.producto.nombre}</p>
          <p className="mt-1 text-sm text-slate-600">
            Precio unitario: {formatPrice(item.producto.precio)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => removeLine(item)}
          className="rounded px-2 py-1 text-sm text-slate-600 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          Eliminar
        </button>
      </div>

      {exclusions.length > 0 ? (
        <p className="mt-2 text-sm text-slate-600">Exclusiones: {exclusions.join(', ')}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`Disminuir cantidad de ${item.producto.nombre}`}
            disabled={item.cantidad <= 1}
            onClick={() => updateLineQuantity(item, item.cantidad - 1)}
            className="size-8 rounded border border-slate-300 text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            −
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
            className="h-8 w-16 rounded border border-slate-300 px-2 text-center text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          />
          <button
            type="button"
            aria-label={`Aumentar cantidad de ${item.producto.nombre}`}
            onClick={() => updateLineQuantity(item, item.cantidad + 1)}
            className="size-8 rounded border border-slate-300 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            +
          </button>
        </div>
        <p className="text-sm font-medium text-slate-900">
          Subtotal: {formatPrice(lineSubtotal(item))}
        </p>
      </div>
    </li>
  )
}
