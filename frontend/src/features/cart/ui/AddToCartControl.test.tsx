import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import type { PublicProductDetail } from '@/shared/api'
import { useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

import { AddToCartControl } from './AddToCartControl'

const baseProduct: PublicProductDetail = {
  id: 1,
  nombre: 'Pizza Margarita',
  descripcion: 'Clásica',
  imagen_url: 'https://img.test/pizza.png',
  precio_base: 1200,
  disponible: true,
  hay_stock: true,
  categorias: [],
  ingredientes: [
    { id: 10, nombre: 'Mozzarella', es_alergeno: true, es_removible: false },
    { id: 11, nombre: 'Tomate', es_alergeno: false, es_removible: true },
    { id: 12, nombre: 'Albahaca', es_alergeno: false, es_removible: true },
  ],
}

beforeEach(() => {
  resetStores()
})

describe('AddToCartControl', () => {
  it('defaults to quantity 1 and offers only removable ingredients', () => {
    render(<AddToCartControl product={baseProduct} />)

    expect(screen.getByLabelText('Cantidad')).toHaveValue(1)
    expect(screen.getByRole('checkbox', { name: 'Tomate' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Albahaca' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Mozzarella' })).not.toBeInTheDocument()
  })

  it('adds the product with the selected quantity and exclusions', async () => {
    const actor = userEvent.setup()
    render(<AddToCartControl product={baseProduct} />)

    await actor.clear(screen.getByLabelText('Cantidad'))
    await actor.type(screen.getByLabelText('Cantidad'), '2')
    await actor.click(screen.getByRole('checkbox', { name: 'Tomate' }))
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      productoId: 1,
      cantidad: 2,
      producto: {
        id: 1,
        nombre: 'Pizza Margarita',
        precio: 1200,
        imagenUrl: 'https://img.test/pizza.png',
      },
      personalizacion: { exclusiones: [11], exclusionesNombres: { 11: 'Tomate' } },
    })
    expect(useUiStore.getState().toasts).toHaveLength(1)
    expect(useUiStore.getState().toasts[0].message).toContain('Pizza Margarita')
  })

  it('adds without personalization when no ingredient is excluded', async () => {
    const actor = userEvent.setup()
    render(<AddToCartControl product={baseProduct} />)

    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    expect(useCartStore.getState().items[0].personalizacion).toBeNull()
  })

  it('rejects quantities lower than 1 and non-integers', async () => {
    const actor = userEvent.setup()
    render(<AddToCartControl product={baseProduct} />)

    const input = screen.getByLabelText('Cantidad')
    await actor.clear(input)
    await actor.type(input, '0')
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    expect(useCartStore.getState().items).toHaveLength(0)
    expect(screen.getByText(/cantidad entera mayor o igual a 1/i)).toBeInTheDocument()

    await actor.clear(input)
    await actor.type(input, '1.5')
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    expect(useCartStore.getState().items).toHaveLength(0)
  })

  it.each([
    { label: 'unavailable', overrides: { disponible: false } },
    { label: 'out of stock', overrides: { hay_stock: false } },
  ])('disables the add button when the product is $label', async ({ overrides }) => {
    const actor = userEvent.setup()
    render(<AddToCartControl product={{ ...baseProduct, ...overrides }} />)

    const button = screen.getByRole('button', { name: 'Agregar al carrito' })
    expect(button).toBeDisabled()

    await actor.click(button)
    expect(useCartStore.getState().items).toHaveLength(0)
  })

  it('merges quantities when adding the same product with the same exclusions again', async () => {
    const actor = userEvent.setup()
    render(<AddToCartControl product={baseProduct} />)

    await actor.clear(screen.getByLabelText('Cantidad'))
    await actor.type(screen.getByLabelText('Cantidad'), '2')
    await actor.click(screen.getByRole('checkbox', { name: 'Tomate' }))
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    await actor.clear(screen.getByLabelText('Cantidad'))
    await actor.type(screen.getByLabelText('Cantidad'), '3')
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0].cantidad).toBe(5)
    expect(items[0].personalizacion).toEqual({
      exclusiones: [11],
      exclusionesNombres: { 11: 'Tomate' },
    })
  })

  it('shows a hint and adds without customization when there are no removable ingredients', async () => {
    const actor = userEvent.setup()
    render(
      <AddToCartControl
        product={{
          ...baseProduct,
          ingredientes: [
            { id: 10, nombre: 'Mozzarella', es_alergeno: true, es_removible: false },
          ],
        }}
      />,
    )

    expect(screen.getByText(/no admite exclusiones/i)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    expect(useCartStore.getState().items).toHaveLength(1)
    expect(useCartStore.getState().items[0].personalizacion).toBeNull()
  })
})
