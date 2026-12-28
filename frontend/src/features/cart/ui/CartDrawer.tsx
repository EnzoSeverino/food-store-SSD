import { useUiStore } from '@/shared/stores/ui-store'
import { Drawer } from '@/shared/ui'

import { CartSummary } from './CartSummary'

export function CartDrawer() {
  const isOpen = useUiStore((state) => state.cartDrawerOpen)
  const closeCartDrawer = useUiStore((state) => state.closeCartDrawer)

  return (
    <Drawer
      isOpen={isOpen}
      onClose={closeCartDrawer}
      title="Mi carrito"
      ariaLabel="Carrito de compras"
      closeLabel="Cerrar carrito"
    >
      <CartSummary />
    </Drawer>
  )
}
