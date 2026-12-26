import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PublicProductDetail } from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import {
  CART_STORAGE_KEY,
  cartLineKey,
  cartProductFromDetail,
  formatCartExclusions,
  lineSubtotal,
  subtotalCents,
  useCartStore,
  type CartItem,
  type CartProduct,
} from '@/shared/stores/cart-store'

const burger: CartProduct = { id: 1, nombre: 'Hamburguesa', precio: 12.5, imagenUrl: '/burger.png' }
const fries: CartProduct = { id: 2, nombre: 'Papas', precio: 0.1 }
const drink: CartProduct = { id: 3, nombre: 'Gaseosa', precio: 2 }

const authUser: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

const cartInitialState = useCartStore.getInitialState()
const authInitialState = useAuthStore.getInitialState()

function persistedItems(): unknown {
  const raw = localStorage.getItem(CART_STORAGE_KEY)

  return raw ? (JSON.parse(raw) as { state: { items: unknown } }).state.items : undefined
}

beforeEach(() => {
  localStorage.clear()
  useCartStore.setState(cartInitialState, true)
  useAuthStore.setState(authInitialState, true)
})

describe('cartStore', () => {
  it('merges the same product with the same customization', () => {
    useCartStore.getState().addItem(burger, 2)
    useCartStore.getState().addItem(burger, 3)

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0].cantidad).toBe(5)
    expect(useCartStore.getState().totalItems()).toBe(5)
  })

  it('keeps separate lines for a different note', () => {
    useCartStore.getState().addItem(burger, 1, { exclusiones: [], nota: 'Sin cebolla' })
    useCartStore.getState().addItem(burger, 1, { exclusiones: [], nota: 'Sin tomate' })

    expect(useCartStore.getState().items).toHaveLength(2)
  })

  it('keeps separate lines for different exclusions', () => {
    useCartStore.getState().addItem(burger, 1, { exclusiones: [5] })
    useCartStore.getState().addItem(burger, 1, { exclusiones: [6] })

    expect(useCartStore.getState().items).toHaveLength(2)
  })

  it('merges exclusions that only differ in order and drops duplicates', () => {
    useCartStore.getState().addItem(burger, 1, { exclusiones: [1, 2] })
    useCartStore.getState().addItem(burger, 1, { exclusiones: [2, 1, 1] })

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0].cantidad).toBe(2)
    expect(items[0].personalizacion?.exclusiones).toEqual([1, 2])
  })

  it('exposes the same line key regardless of exclusions order', () => {
    expect(cartLineKey(1, { exclusiones: [1, 2] })).toBe(cartLineKey(1, { exclusiones: [2, 1] }))
  })

  it('sums prices in integer cents so 0.10 x 3 is 0.30', () => {
    useCartStore.getState().addItem(fries, 3)

    const total = useCartStore.getState().totalPrice()

    expect(total).toBe(0.3)
    expect(total).not.toBe(0.30000000000000004)
  })

  it('maps a public product detail into a cart product', () => {
    const detail: PublicProductDetail = {
      id: 9,
      nombre: 'Empanada',
      descripcion: 'De carne',
      imagen_url: 'https://img.test/empanada.png',
      precio_base: 850.5,
      disponible: true,
      hay_stock: true,
      categorias: [],
      ingredientes: [],
    }

    expect(cartProductFromDetail(detail)).toEqual({
      id: 9,
      nombre: 'Empanada',
      precio: 850.5,
      imagenUrl: 'https://img.test/empanada.png',
    })
  })

  it('computes per-line subtotals in integer cents so 0.10 x 3 is 0.30', () => {
    const item: CartItem = {
      productoId: fries.id,
      producto: fries,
      cantidad: 3,
      personalizacion: null,
    }

    expect(subtotalCents(item)).toBe(30)
    expect(lineSubtotal(item)).toBe(0.3)
    expect(lineSubtotal(item)).not.toBe(0.30000000000000004)
  })

  it('returns zero totals for an empty cart', () => {
    expect(useCartStore.getState().totalItems()).toBe(0)
    expect(useCartStore.getState().totalPrice()).toBe(0)
  })

  it('removes the line when the quantity reaches zero, also in the storage', () => {
    useCartStore.getState().addItem(burger, 2)

    useCartStore.getState().updateQuantity(burger.id, 0)

    expect(useCartStore.getState().items).toHaveLength(0)
    expect(persistedItems()).toEqual([])
  })

  it('removes a line and can clear the whole cart', () => {
    useCartStore.getState().addItem(burger, 2)
    useCartStore.getState().addItem(fries, 1)

    useCartStore.getState().removeItem(burger.id)
    expect(useCartStore.getState().items).toHaveLength(1)

    useCartStore.getState().clearCart()
    expect(useCartStore.getState().items).toHaveLength(0)
    expect(persistedItems()).toEqual([])
  })

  it('finds a line by product and customization', () => {
    useCartStore.getState().addItem(drink, 2, { exclusiones: [3] })

    expect(useCartStore.getState().getItem(drink.id, { exclusiones: [3] })?.cantidad).toBe(2)
    expect(useCartStore.getState().getItem(drink.id)).toBeUndefined()
  })

  it('rehydrates the cart from localStorage', async () => {
    useCartStore.getState().addItem(burger, 2, { exclusiones: [1], nota: 'Sin sal' })
    vi.resetModules()

    const { useCartStore: rehydrated } = await import('@/shared/stores/cart-store')

    expect(rehydrated.getState().items).toHaveLength(1)
    expect(rehydrated.getState().items[0].cantidad).toBe(2)
    expect(rehydrated.getState().items[0].personalizacion).toEqual({
      exclusiones: [1],
      nota: 'Sin sal',
    })
  })

  it('updates the price of one matching line without touching another line of the same product', () => {
    useCartStore.getState().addItem(burger, 2, { exclusiones: [5] })
    useCartStore.getState().addItem(burger, 3)
    const before = useCartStore.getState().items
    const target = before[0]

    useCartStore.getState().updateLinePrice(burger.id, { exclusiones: [5] }, 15.75)

    const after = useCartStore.getState().items
    expect(after).toHaveLength(2)
    expect(after[0].producto.precio).toBe(15.75)
    expect(after[0].productoId).toBe(target.productoId)
    expect(after[0].cantidad).toBe(2)
    expect(after[0].producto.nombre).toBe('Hamburguesa')
    expect(after[0].producto.imagenUrl).toBe('/burger.png')
    expect(after[0].personalizacion).toEqual({ exclusiones: [5] })
    expect(after[1].producto.precio).toBe(12.5)
    expect(after[1].cantidad).toBe(3)
    expect(after[1].personalizacion).toBeNull()
    expect(persistedItems()).toEqual(after)
  })

  it('does nothing when updating the price of an absent line', () => {
    useCartStore.getState().addItem(burger, 2)
    const before = useCartStore.getState().items

    useCartStore.getState().updateLinePrice(burger.id, { exclusiones: [9] }, 99)
    useCartStore.getState().updateLinePrice(999, null, 99)

    expect(useCartStore.getState().items).toEqual(before)
    expect(useCartStore.getState().totalPrice()).toBe(25)
  })

  it('keeps its items through the logout of the auth store', () => {
    useCartStore.getState().addItem(burger, 2)
    useAuthStore.getState().login(
      { accessToken: 'access-1' },
      authUser,
    )

    useAuthStore.getState().logout()

    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useCartStore.getState().items).toHaveLength(1)
    expect(useCartStore.getState().items[0].cantidad).toBe(2)
  })

  it('ignores non-finite quantities (NaN, Infinity, -Infinity) in addItem and updateQuantity', () => {
    useCartStore.getState().addItem(burger, Number.NaN)
    useCartStore.getState().addItem(burger, Number.POSITIVE_INFINITY)
    useCartStore.getState().addItem(burger, Number.NEGATIVE_INFINITY)
    expect(useCartStore.getState().items).toHaveLength(0)

    useCartStore.getState().addItem(burger, 2)
    useCartStore.getState().updateQuantity(burger.id, Number.NaN)
    useCartStore.getState().updateQuantity(burger.id, Number.POSITIVE_INFINITY)
    useCartStore.getState().updateQuantity(burger.id, Number.NEGATIVE_INFINITY)

    expect(useCartStore.getState().items).toHaveLength(1)
    expect(useCartStore.getState().items[0].cantidad).toBe(2)
    expect(useCartStore.getState().totalItems()).toBe(2)
    expect(useCartStore.getState().totalPrice()).toBe(25)
  })

  it('updates product metadata and merges exclusion names when re-adding the same line', () => {
    useCartStore.getState().addItem(burger, 1, { exclusiones: [5] })
    const updatedBurger: CartProduct = {
      id: burger.id,
      nombre: 'Hamburguesa Especial',
      precio: 15,
      imagenUrl: '/burger-v2.png',
    }

    useCartStore.getState().addItem(updatedBurger, 2, {
      exclusiones: [5],
      exclusionesNombres: { 5: 'Cebolla' },
    })

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0].cantidad).toBe(3)
    expect(items[0].producto).toEqual(updatedBurger)
    expect(items[0].personalizacion).toEqual({
      exclusiones: [5],
      exclusionesNombres: { 5: 'Cebolla' },
    })
  })

  it('formats exclusion names with id fallback for legacy lines', () => {
    expect(
      formatCartExclusions({
        exclusiones: [5, 8],
        exclusionesNombres: { 5: 'Cebolla' },
      }),
    ).toEqual(['Cebolla', '8'])
    expect(formatCartExclusions(null)).toEqual([])
  })
})
