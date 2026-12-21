import { useEffect } from 'react'
import { createPortal } from 'react-dom'

import { useUiStore } from '@/shared/stores/ui-store'

import { CartSummary } from './CartSummary'

export function CartDrawer() {
  const isOpen = useUiStore((state) => state.cartDrawerOpen)
  const closeCartDrawer = useUiStore((state) => state.closeCartDrawer)

  useEffect(() => {
    if (!isOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeCartDrawer()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, closeCartDrawer])

  if (!isOpen) {
    return null
  }

  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        data-cart-backdrop=""
        aria-hidden="true"
        className="absolute inset-0 bg-slate-950/50"
        onClick={closeCartDrawer}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Carrito de compras"
        className="relative z-10 flex h-full w-full max-w-md flex-col bg-slate-50 p-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Mi carrito</h2>
          <button
            type="button"
            aria-label="Cerrar carrito"
            onClick={closeCartDrawer}
            className="rounded px-2 py-1 text-xl leading-none text-slate-600 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="mt-4 flex-1 overflow-y-auto">
          <CartSummary />
        </div>
      </aside>
    </div>,
    document.body,
  )
}
