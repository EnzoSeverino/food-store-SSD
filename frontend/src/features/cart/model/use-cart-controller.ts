import { useState } from 'react'

import { useUiStore } from '@/shared/stores/ui-store'

import { useCartItems, useCartTotal } from './use-cart'

export function useCartController() {
  const items = useCartItems()
  const total = useCartTotal()
  const closeCartDrawer = useUiStore((state) => state.closeCartDrawer)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)

  return {
    items,
    total,
    isEmpty: items.length === 0,
    clearDialogOpen,
    openClearDialog: () => setClearDialogOpen(true),
    closeClearDialog: () => setClearDialogOpen(false),
    closeCartDrawer,
  }
}
