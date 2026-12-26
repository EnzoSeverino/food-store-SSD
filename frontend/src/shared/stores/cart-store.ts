import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { PublicProductDetail, PublicProductSummary } from '@/shared/api'

export interface CartProduct {
  id: number
  nombre: string
  precio: number
  imagenUrl?: string
}

export interface CartCustomization {
  exclusiones: number[]
  exclusionesNombres?: Record<number, string>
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

  const exclusiones = [
    ...new Set(
      personalizacion.exclusiones.filter(
        (id) => Number.isFinite(id) && Number.isInteger(id) && id > 0,
      ),
    ),
  ].sort((a, b) => a - b)
  const nota = personalizacion.nota?.trim()

  if (exclusiones.length === 0 && !nota) {
    return null
  }

  let exclusionesNombres: Record<number, string> | undefined
  if (personalizacion.exclusionesNombres) {
    const cleaned: Record<number, string> = {}
    for (const id of exclusiones) {
      const rawName = personalizacion.exclusionesNombres[id]
      const trimmed = typeof rawName === 'string' ? rawName.trim() : ''
      if (trimmed) {
        cleaned[id] = trimmed
      }
    }
    if (Object.keys(cleaned).length > 0) {
      exclusionesNombres = cleaned
    }
  }

  return {
    exclusiones,
    ...(exclusionesNombres ? { exclusionesNombres } : {}),
    ...(nota ? { nota } : {}),
  }
}

export function formatCartExclusions(
  personalizacion: CartCustomization | null | undefined,
): string[] {
  const exclusiones = personalizacion?.exclusiones ?? []
  const nombres = personalizacion?.exclusionesNombres

  return exclusiones.map((id) => {
    const rawName = nombres?.[id]
    const trimmed = typeof rawName === 'string' ? rawName.trim() : ''
    return trimmed || String(id)
  })
}

function mergeCustomizationMetadata(
  existing: CartCustomization | null,
  incoming: CartCustomization | null,
): CartCustomization | null {
  if (!existing) {
    return incoming
  }
  if (!incoming) {
    return existing
  }
  const mergedNombres: Record<number, string> = {
    ...(existing.exclusionesNombres ?? {}),
    ...(incoming.exclusionesNombres ?? {}),
  }
  return normalizeCustomization({
    exclusiones: existing.exclusiones,
    ...(Object.keys(mergedNombres).length > 0 ? { exclusionesNombres: mergedNombres } : {}),
    ...(existing.nota ? { nota: existing.nota } : {}),
  })
}

export function cartLineKey(
  productoId: number,
  personalizacion: CartCustomization | null | undefined,
): string {
  const normalized = normalizeCustomization(personalizacion)

  return `${productoId}|${normalized?.exclusiones.join(',') ?? ''}|${normalized?.nota ?? ''}`
}

export function cartProductFromSummary(product: PublicProductSummary): CartProduct {
  return {
    id: product.id,
    nombre: product.nombre,
    precio: product.precio_base,
    imagenUrl: product.imagen_url,
  }
}

export function cartProductFromDetail(product: PublicProductDetail): CartProduct {
  return cartProductFromSummary(product)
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
        if (!Number.isFinite(cantidad)) {
          return
        }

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
              lineKeyOf(item) === key
                ? {
                    ...item,
                    producto,
                    cantidad: item.cantidad + delta,
                    personalizacion: mergeCustomizationMetadata(item.personalizacion, normalized),
                  }
                : item,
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
        if (!Number.isFinite(cantidad)) {
          return
        }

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
