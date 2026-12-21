import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  lineActions,
  removeLine,
  updateLineQuantity,
  useCartItemCount,
  useCartItems,
  useCartTotal,
} from '@/features/cart/model/use-cart'
import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

const pizza = { id: 1, nombre: 'Pizza', precio: 10, imagenUrl: '/pizza.png' }

beforeEach(() => {
  resetStores()
})

describe('cart hooks and bound line actions', () => {
  it('selects items, item count and total from the store', () => {
    useCartStore.getState().addItem(pizza, 2)
    useCartStore.getState().addItem(pizza, 1, { exclusiones: [4] })

    const { result: items } = renderHook(() => useCartItems())
    const { result: count } = renderHook(() => useCartItemCount())
    const { result: total } = renderHook(() => useCartTotal())

    expect(items.current).toHaveLength(2)
    expect(count.current).toBe(3)
    expect(total.current).toBe(30)
  })

  it('updates and removes two lines of the same product independently', () => {
    useCartStore.getState().addItem(pizza, 1)
    useCartStore.getState().addItem(pizza, 2, { exclusiones: [4] })

    const [plainLine, customizedLine] = useCartStore.getState().items

    act(() => {
      updateLineQuantity(customizedLine, 5)
    })

    expect(useCartStore.getState().items).toHaveLength(2)
    expect(useCartStore.getState().getItem(pizza.id)?.cantidad).toBe(1)
    expect(
      useCartStore.getState().getItem(pizza.id, { exclusiones: [4] })?.cantidad,
    ).toBe(5)

    act(() => {
      removeLine(plainLine)
    })

    expect(useCartStore.getState().items).toHaveLength(1)
    expect(useCartStore.getState().items[0].personalizacion).toEqual({ exclusiones: [4] })
  })

  it('binds the line customization to the actions of a row', () => {
    useCartStore.getState().addItem(pizza, 1)
    useCartStore.getState().addItem(pizza, 1, { exclusiones: [7] })

    const customizedLine = useCartStore.getState().items[1]
    const actions = lineActions(customizedLine)

    act(() => {
      actions.setQuantity(0)
    })

    const remaining = useCartStore.getState().items
    expect(remaining).toHaveLength(1)
    expect(remaining[0].personalizacion).toBeNull()
  })
})
