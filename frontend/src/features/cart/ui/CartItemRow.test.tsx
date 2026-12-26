import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import type { CartItem } from '@/shared/stores/cart-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

import { useCartItems } from '../model/use-cart'
import { CartItemRow } from './CartItemRow'

function normalizedText(element: HTMLElement): string {
  return (element.textContent ?? '').replace(/\u00a0/g, ' ').trim()
}

function CartHarness() {
  const items = useCartItems()

  return (
    <ul>
      {items.map((item) => (
        <CartItemRow
          key={`${item.productoId}|${item.personalizacion?.exclusiones.join(',') ?? ''}|${item.personalizacion?.nota ?? ''}`}
          item={item}
        />
      ))}
    </ul>
  )
}

const pizza = { id: 1, nombre: 'Pizza', precio: 12.5 }

function seed(): void {
  useCartStore.getState().addItem(pizza, 2, { exclusiones: [10, 11] })
}

beforeEach(() => {
  resetStores()
})

describe('CartItemRow', () => {
  it('renders name, unit price, quantity, exclusions and line subtotal to two decimals', () => {
    seed()
    render(<CartHarness />)

    const row = screen.getAllByRole('listitem')[0]
    expect(within(row).getByText('Pizza')).toBeInTheDocument()
    expect(
      within(row).getByText((_, element) =>
        element ? normalizedText(element as HTMLElement) === 'Precio unitario: $ 12,50' : false,
      ),
    ).toBeInTheDocument()
    expect(within(row).getByRole('spinbutton')).toHaveValue(2)
    expect(within(row).getByText('Exclusiones: 10, 11')).toBeInTheDocument()
    expect(
      within(row).getByText((_, element) =>
        element?.tagName === 'P' &&
        normalizedText(element as HTMLElement) === 'Subtotal: $ 25,00',
      ),
    ).toBeInTheDocument()
  })

  it('displays ingredient names when exclusions carry metadata', () => {
    useCartStore.getState().addItem(pizza, 1, {
      exclusiones: [10, 11],
      exclusionesNombres: { 10: 'Mozzarella', 11: 'Tomate' },
    })
    render(<CartHarness />)

    const row = screen.getAllByRole('listitem')[0]
    expect(within(row).getByText('Exclusiones: Mozzarella, Tomate')).toBeInTheDocument()
  })

  it('updates the quantity with the increment and decrement controls', async () => {
    const actor = userEvent.setup()
    seed()
    render(<CartHarness />)

    await actor.click(screen.getByRole('button', { name: 'Aumentar cantidad de Pizza' }))
    expect(useCartStore.getState().items[0].cantidad).toBe(3)

    await actor.click(screen.getByRole('button', { name: 'Disminuir cantidad de Pizza' }))
    await actor.click(screen.getByRole('button', { name: 'Disminuir cantidad de Pizza' }))
    expect(useCartStore.getState().items[0].cantidad).toBe(1)
    expect(
      screen.getByRole('button', { name: 'Disminuir cantidad de Pizza' }),
    ).toBeDisabled()
  })

  it('removes the line when the quantity is set to zero', async () => {
    const actor = userEvent.setup()
    seed()
    render(<CartHarness />)

    const input = screen.getByRole('spinbutton')
    await actor.clear(input)
    await actor.type(input, '0')

    expect(useCartStore.getState().items).toHaveLength(0)
  })

  it('ignores non-numeric input and restores the current quantity on blur', async () => {
    const actor = userEvent.setup()
    seed()
    render(<CartHarness />)

    const input = screen.getByRole('spinbutton')
    await actor.clear(input)
    expect(useCartStore.getState().items[0].cantidad).toBe(2)

    await actor.tab()
    expect(input).toHaveValue(2)
  })

  it('removes only the targeted line when the same product appears twice', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(pizza, 1)
    useCartStore.getState().addItem(pizza, 2, { exclusiones: [10] })
    render(<CartHarness />)

    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(2)

    const customizedRow = rows[1]
    await actor.click(within(customizedRow).getByRole('button', { name: 'Eliminar' }))

    const remaining: CartItem[] = useCartStore.getState().items
    expect(remaining).toHaveLength(1)
    expect(remaining[0].cantidad).toBe(1)
    expect(remaining[0].personalizacion).toBeNull()
  })

  it('renders a product thumbnail when imagenUrl is provided and omits img otherwise', () => {
    useCartStore.getState().addItem({ ...pizza, imagenUrl: 'https://img.test/pizza.png' }, 1)
    useCartStore.getState().addItem({ id: 2, nombre: 'Bebida', precio: 5 }, 1)
    render(<CartHarness />)

    const rows = screen.getAllByRole('listitem')
    expect(within(rows[0]).getByRole('img', { name: 'Pizza' })).toHaveAttribute(
      'src',
      'https://img.test/pizza.png',
    )
    expect(within(rows[1]).queryByRole('img')).not.toBeInTheDocument()
  })
})
