import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

import { CartSummary } from './CartSummary'

function normalizedText(element: HTMLElement): string {
  return (element.textContent ?? '').replace(/\u00a0/g, ' ').trim()
}

function renderSummary() {
  return render(
    <MemoryRouter>
      <CartSummary />
    </MemoryRouter>,
  )
}

const burger = { id: 1, nombre: 'Hamburguesa', precio: 12.5 }
const fries = { id: 2, nombre: 'Papas', precio: 0.1 }

beforeEach(() => {
  resetStores()
})

describe('CartSummary', () => {
  it('shows the empty state with a link to the catalog', () => {
    renderSummary()

    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Ir al catálogo' })
    expect(link).toHaveAttribute('href', '/')
  })

  it('renders every line with its fields and the total to two decimals', () => {
    useCartStore.getState().addItem(burger, 2, { exclusiones: [5] })
    useCartStore.getState().addItem(fries, 3)
    renderSummary()

    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(2)

    expect(within(rows[0]).getByText('Hamburguesa')).toBeInTheDocument()
    expect(within(rows[0]).getByText('Exclusiones: 5')).toBeInTheDocument()
    expect(
      within(rows[0]).getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          normalizedText(element as HTMLElement) === 'Subtotal: $ 25,00',
      ),
    ).toBeInTheDocument()

    expect(within(rows[1]).getByText('Papas')).toBeInTheDocument()
    expect(
      within(rows[1]).getByText(
        (_, element) =>
          element?.tagName === 'P' && normalizedText(element as HTMLElement) === 'Subtotal: $ 0,30',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText((_, element) =>
        element ? normalizedText(element as HTMLElement) === 'Total: $ 25,30' : false,
      ),
    ).toBeInTheDocument()
  })

  it('recalculates the total immediately when a line quantity changes', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    renderSummary()

    await actor.click(screen.getByRole('button', { name: 'Aumentar cantidad de Hamburguesa' }))

    expect(useCartStore.getState().totalPrice()).toBe(25)
    expect(
      screen.getByText((_, element) =>
        element ? normalizedText(element as HTMLElement) === 'Total: $ 25,00' : false,
      ),
    ).toBeInTheDocument()
  })

  it('removes a line when its quantity is set to zero', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    useCartStore.getState().addItem(fries, 1)
    renderSummary()

    const input = screen.getByRole('spinbutton', { name: 'Cantidad de Hamburguesa' })
    await actor.clear(input)
    await actor.type(input, '0')

    expect(screen.queryByText('Hamburguesa')).not.toBeInTheDocument()
    expect(screen.getByText('Papas')).toBeInTheDocument()
  })

  it('removes an individual line without touching the others', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    useCartStore.getState().addItem(fries, 1)
    renderSummary()

    const rows = screen.getAllByRole('listitem')
    await actor.click(within(rows[0]).getByRole('button', { name: 'Eliminar' }))

    expect(screen.queryByText('Hamburguesa')).not.toBeInTheDocument()
    expect(screen.getByText('Papas')).toBeInTheDocument()
    expect(useCartStore.getState().items).toHaveLength(1)
  })

  it('shows an Iniciar checkout link that navigates without mutating the cart', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    useCartStore.getState().addItem(fries, 3)
    const before = useCartStore.getState().items
    renderSummary()

    const link = screen.getByRole('link', { name: 'Iniciar checkout' })
    expect(link).toHaveAttribute('href', '/checkout')

    await actor.click(link)

    expect(useCartStore.getState().items).toEqual(before)
    expect(useCartStore.getState().totalItems()).toBe(5)
  })

  it('does not show the checkout link when the cart is empty', () => {
    renderSummary()

    expect(screen.queryByRole('link', { name: 'Iniciar checkout' })).not.toBeInTheDocument()
  })

  it('clears the cart only after confirming the dialog', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    useCartStore.getState().addItem(fries, 1)
    renderSummary()

    await actor.click(screen.getByRole('button', { name: 'Vaciar carrito' }))
    expect(screen.getByRole('dialog', { name: '¿Vaciar el carrito?' })).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useCartStore.getState().items).toHaveLength(2)

    await actor.click(screen.getByRole('button', { name: 'Vaciar carrito' }))
    await actor.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(useCartStore.getState().items).toHaveLength(0)
    expect(useCartStore.getState().totalPrice()).toBe(0)
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
  })
})
