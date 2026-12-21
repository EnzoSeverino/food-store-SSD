import { useCartStore } from '@/shared/stores/cart-store'
import { Button, Modal } from '@/shared/ui'

export interface ClearCartDialogProps {
  isOpen: boolean
  onClose: () => void
}

export function ClearCartDialog({ isOpen, onClose }: ClearCartDialogProps) {
  const clearCart = useCartStore((state) => state.clearCart)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="¿Vaciar el carrito?">
      <p className="text-sm text-slate-600">
        Se eliminarán todos los productos del carrito. Esta acción no se puede deshacer.
      </p>
      <div className="mt-6 flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={() => {
            clearCart()
            onClose()
          }}
        >
          Confirmar
        </Button>
      </div>
    </Modal>
  )
}
