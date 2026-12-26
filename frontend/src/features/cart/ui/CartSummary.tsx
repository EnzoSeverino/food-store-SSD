import { Lock, ShoppingCart } from 'lucide-react'
import { Link } from 'react-router-dom'

import { cn, formatPrice } from '@/shared/lib'
import { Button, Card, EmptyState, buttonVariants } from '@/shared/ui'

import { useCartController } from '../model/use-cart-controller'
import { CartItemRow } from './CartItemRow'
import { ClearCartDialog } from './ClearCartDialog'

export interface CartSummaryProps {
  layout?: 'compact' | 'page'
}

export function CartSummary({ layout = 'compact' }: CartSummaryProps) {
  const {
    items,
    total,
    isEmpty,
    clearDialogOpen,
    openClearDialog,
    closeClearDialog,
    closeCartDrawer,
  } = useCartController()

  if (isEmpty) {
    return (
      <EmptyState
        icon={<ShoppingCart className="size-10" />}
        title="Tu carrito está vacío."
        description="Agregá productos del catálogo para armar tu pedido."
        action={
          <Link to="/" onClick={closeCartDrawer} className={buttonVariants('primary', 'sm')}>
            Ir al catálogo
          </Link>
        }
      />
    )
  }

  const totalItems = items.reduce((sum, item) => sum + item.cantidad, 0)
  const itemsList = (
    <ul className="space-y-3" aria-label="Productos en el carrito">
      {items.map((item) => (
        <CartItemRow
          key={`${item.productoId}|${item.personalizacion?.exclusiones.join(',') ?? ''}|${item.personalizacion?.nota ?? ''}`}
          item={item}
        />
      ))}
    </ul>
  )

  if (layout === 'page') {
    return (
      <>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <p className="text-sm tabular-nums text-ink-muted">
              {totalItems} {totalItems === 1 ? 'ítem' : 'ítems'}
            </p>
            {itemsList}
          </div>

          <aside className="lg:col-span-4">
            <Card padding="lg" className="sticky top-24 space-y-5">
              <h2 className="font-display text-lg font-semibold text-ink">Resumen del carrito</h2>
              <div className="space-y-1.5 border-t border-border pt-4">
                <p className="font-display text-lg font-bold tabular-nums text-ink">
                  Total: {formatPrice(total)}
                </p>
                <p className="text-xs text-ink-subtle">
                  El costo de envío se confirma en el siguiente paso.
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <Link
                  to="/checkout"
                  onClick={closeCartDrawer}
                  className={cn(buttonVariants('primary', 'lg'), 'w-full')}
                >
                  Iniciar checkout
                </Link>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={openClearDialog}
                >
                  Vaciar carrito
                </Button>
              </div>
              <div className="flex items-center justify-center gap-1.5 text-xs text-ink-subtle">
                <Lock className="size-3.5" aria-hidden="true" />
                <span>Compra protegida</span>
              </div>
            </Card>
          </aside>
        </div>

        <ClearCartDialog isOpen={clearDialogOpen} onClose={closeClearDialog} />
      </>
    )
  }

  return (
    <div className="space-y-4">
      {itemsList}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="font-display text-base font-bold tabular-nums text-ink">
          Total: {formatPrice(total)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={openClearDialog}>
            Vaciar carrito
          </Button>
          <Link to="/checkout" onClick={closeCartDrawer} className={buttonVariants('primary')}>
            Iniciar checkout
          </Link>
        </div>
      </div>

      <ClearCartDialog isOpen={clearDialogOpen} onClose={closeClearDialog} />
    </div>
  )
}
