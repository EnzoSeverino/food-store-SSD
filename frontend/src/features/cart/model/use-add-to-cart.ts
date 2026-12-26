import { useState } from 'react'

import type { PublicProductDetail } from '@/shared/api'
import { cartProductFromDetail, useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'

export function useAddToCart(product: PublicProductDetail) {
  const addItem = useCartStore((state) => state.addItem)
  const pushToast = useUiStore((state) => state.pushToast)
  const [quantity, setQuantity] = useState('1')
  const [excluded, setExcluded] = useState<number[]>([])
  const [quantityError, setQuantityError] = useState<string | null>(null)

  const removableIngredients = product.ingredientes.filter((ingredient) => ingredient.es_removible)
  const canAdd = product.disponible && product.hay_stock

  const toggleExclusion = (ingredientId: number) => {
    setExcluded((current) =>
      current.includes(ingredientId)
        ? current.filter((id) => id !== ingredientId)
        : [...current, ingredientId],
    )
  }

  const handleAdd = () => {
    const parsedQuantity = Number(quantity)

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      setQuantityError('Ingresá una cantidad entera mayor o igual a 1.')
      return
    }

    if (!canAdd) {
      return
    }

    setQuantityError(null)

    const selectedIngredients = removableIngredients.filter((ingredient) =>
      excluded.includes(ingredient.id),
    )
    const exclusiones = selectedIngredients.map((ingredient) => ingredient.id)
    const exclusionesNombres = Object.fromEntries(
      selectedIngredients.map((ingredient) => [ingredient.id, ingredient.nombre]),
    )

    addItem(
      cartProductFromDetail(product),
      parsedQuantity,
      exclusiones.length > 0 ? { exclusiones, exclusionesNombres } : null,
    )
    pushToast({ message: `${product.nombre} se agregó al carrito.`, variant: 'success' })
  }

  return {
    quantity,
    setQuantity,
    excluded,
    quantityError,
    removableIngredients,
    canAdd,
    toggleExclusion,
    handleAdd,
  }
}
