import { useState } from 'react'
import { Link } from 'react-router-dom'

import { formatPrice } from '@/shared/lib'
import { useUiStore } from '@/shared/stores/ui-store'
import { Button } from '@/shared/ui'

import { useCartItems, useCartTotal } from '../model/use-cart'
import { CartItemRow } from './CartItemRow'
import { ClearCartDialog } from './ClearCartDialog'

export function CartSummary() {
  const items = useCartItems()
  const total = useCartTotal()
  const closeCartDrawer = useUiStore((state) => state.closeCartDrawer)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
        <p className="font-medium text-slate-900">Tu carrito está vacío.</p>
        <p className="mt-1 text-sm">Agregá productos del catálogo para armar tu pedido.</p>
        <Link
          to="/"
          className="mt-4 inline-block text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
        >
          Ir al catálogo
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-3" aria-label="Productos en el carrito">
        {items.map((item) => (
          <CartItemRow
            key={`${item.productoId}|${item.personalizacion?.exclusiones.join(',') ?? ''}|${item.personalizacion?.nota ?? ''}`}
            item={item}
          />
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-base font-semibold text-slate-900">Total: {formatPrice(total)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => setClearDialogOpen(true)}>
            Vaciar carrito
          </Button>
          <Link
            to="/checkout"
            onClick={closeCartDrawer}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Iniciar checkout
          </Link>
        </div>
      </div>

      <ClearCartDialog isOpen={clearDialogOpen} onClose={() => setClearDialogOpen(false)} />
    </div>
  )
}
