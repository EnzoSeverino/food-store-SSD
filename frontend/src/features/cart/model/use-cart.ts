import { useCartStore, type CartItem } from '@/shared/stores/cart-store'

export function useCartItems(): CartItem[] {
  return useCartStore((state) => state.items)
}

export function useCartItemCount(): number {
  return useCartStore((state) => state.totalItems())
}

export function useCartTotal(): number {
  return useCartStore((state) => state.totalPrice())
}

export function updateLineQuantity(item: CartItem, cantidad: number): void {
  useCartStore.getState().updateQuantity(item.productoId, cantidad, item.personalizacion)
}

export function removeLine(item: CartItem): void {
  useCartStore.getState().removeItem(item.productoId, item.personalizacion)
}

export function lineActions(item: CartItem) {
  return {
    setQuantity: (cantidad: number) => updateLineQuantity(item, cantidad),
    remove: () => removeLine(item),
  }
}
