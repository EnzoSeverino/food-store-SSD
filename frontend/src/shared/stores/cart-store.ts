import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { PublicProductDetail } from '@/shared/api'

export interface CartProduct {
  id: number
  nombre: string
  precio: number
  imagenUrl?: string
}

export interface CartCustomization {
  exclusiones: number[]
  nota?: string
}

export interface CartItem {
  productoId: number
  producto: CartProduct
  cantidad: number
  personalizacion: CartCustomization | null
}

export interface CartState {
  items: CartItem[]
  addItem: (
    producto: CartProduct,
    cantidad: number,
    personalizacion?: CartCustomization | null,
  ) => void
  removeItem: (productoId: number, personalizacion?: CartCustomization | null) => void
  updateQuantity: (
    productoId: number,
    cantidad: number,
    personalizacion?: CartCustomization | null,
  ) => void
  updateLinePrice: (
    productoId: number,
    personalizacion: CartCustomization | null | undefined,
    precio: number,
  ) => void
  clearCart: () => void
  totalItems: () => number
  totalPrice: () => number
  getItem: (
    productoId: number,
    personalizacion?: CartCustomization | null,
  ) => CartItem | undefined
}

export const CART_STORAGE_KEY = 'food-store-cart'

export function normalizeCustomization(
  personalizacion: CartCustomization | null | undefined,
): CartCustomization | null {
  if (!personalizacion) {
    return null
  }

  const exclusiones = [...new Set(personalizacion.exclusiones)].sort((a, b) => a - b)
  const nota = personalizacion.nota?.trim()

  if (exclusiones.length === 0 && !nota) {
    return null
  }

  return { exclusiones, ...(nota ? { nota } : {}) }
}

export function cartLineKey(
  productoId: number,
  personalizacion: CartCustomization | null | undefined,
): string {
  const normalized = normalizeCustomization(personalizacion)

  return `${productoId}|${normalized?.exclusiones.join(',') ?? ''}|${normalized?.nota ?? ''}`
}

export function cartProductFromDetail(product: PublicProductDetail): CartProduct {
  return {
    id: product.id,
    nombre: product.nombre,
    precio: product.precio_base,
    imagenUrl: product.imagen_url,
  }
}

export function subtotalCents(item: CartItem): number {
  return Math.round(item.producto.precio * 100) * item.cantidad
}

export function lineSubtotal(item: CartItem): number {
  return subtotalCents(item) / 100
}

function lineKeyOf(item: CartItem): string {
  return cartLineKey(item.productoId, item.personalizacion)
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (producto, cantidad, personalizacion) => {
        const delta = Math.trunc(cantidad)

        if (delta <= 0) {
          return
        }

        const normalized = normalizeCustomization(personalizacion)
        const key = cartLineKey(producto.id, normalized)
        const items = get().items
        const existing = items.find((item) => lineKeyOf(item) === key)

        if (existing) {
          set({
            items: items.map((item) =>
              lineKeyOf(item) === key ? { ...item, cantidad: item.cantidad + delta } : item,
            ),
          })
          return
        }

        set({
          items: [
            ...items,
            {
              productoId: producto.id,
              producto,
              cantidad: delta,
              personalizacion: normalized,
            },
          ],
        })
      },
      removeItem: (productoId, personalizacion) => {
        if (personalizacion === undefined) {
          set({ items: get().items.filter((item) => item.productoId !== productoId) })
          return
        }

        const key = cartLineKey(productoId, personalizacion)
        set({ items: get().items.filter((item) => lineKeyOf(item) !== key) })
      },
      updateQuantity: (productoId, cantidad, personalizacion = null) => {
        const key = cartLineKey(productoId, personalizacion)
        const nextQuantity = Math.trunc(cantidad)

        if (nextQuantity <= 0) {
          set({ items: get().items.filter((item) => lineKeyOf(item) !== key) })
          return
        }

        set({
          items: get().items.map((item) =>
            lineKeyOf(item) === key ? { ...item, cantidad: nextQuantity } : item,
          ),
        })
      },
      updateLinePrice: (productoId, personalizacion, precio) => {
        const key = cartLineKey(productoId, personalizacion)
        const items = get().items

        if (!items.some((item) => lineKeyOf(item) === key)) {
          return
        }

        set({
          items: items.map((item) =>
            lineKeyOf(item) === key
              ? { ...item, producto: { ...item.producto, precio } }
              : item,
          ),
        })
      },
      clearCart: () => {
        set({ items: [] })
      },
      totalItems: () => get().items.reduce((sum, item) => sum + item.cantidad, 0),
      totalPrice: () => {
        const cents = get().items.reduce((sum, item) => sum + subtotalCents(item), 0)

        return cents / 100
      },
      getItem: (productoId, personalizacion = null) => {
        const key = cartLineKey(productoId, personalizacion)

        return get().items.find((item) => lineKeyOf(item) === key)
      },
    }),
    {
      name: CART_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ items: state.items }),
    },
  ),
)
