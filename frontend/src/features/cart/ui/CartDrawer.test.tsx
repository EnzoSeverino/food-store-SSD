import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

import { CartDrawer } from './CartDrawer'

const burger = { id: 1, nombre: 'Hamburguesa', precio: 12.5 }

function renderDrawer() {
  return render(
    <MemoryRouter>
      <CartDrawer />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetStores()
})

describe('CartDrawer', () => {
  it('stays closed until the UI store opens it', () => {
    renderDrawer()
    expect(screen.queryByRole('dialog', { name: 'Carrito de compras' })).not.toBeInTheDocument()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })

    expect(screen.getByRole('dialog', { name: 'Carrito de compras' })).toBeInTheDocument()
  })

  it('closes from the close button, the backdrop and the Escape key', async () => {
    const actor = userEvent.setup()
    renderDrawer()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })
    await actor.click(screen.getByRole('button', { name: 'Cerrar carrito' }))
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })
    const backdrop = document.querySelector('[data-drawer-backdrop]')
    expect(backdrop).not.toBeNull()
    await actor.click(backdrop as HTMLElement)
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)

    act(() => {
      useUiStore.getState().openCartDrawer()
    })
    await actor.keyboard('{Escape}')
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('traps focus inside the drawer and locks/restores body scroll', async () => {
    const actor = userEvent.setup()
    renderDrawer()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })

    expect(document.body.style.overflow).toBe('hidden')
    const closeButton = screen.getByRole('button', { name: 'Cerrar carrito' })
    expect(closeButton).toHaveFocus()

    await actor.tab()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveFocus()

    await actor.tab()
    expect(closeButton).toHaveFocus()

    await actor.keyboard('{Escape}')
    expect(document.body.style.overflow).toBe('')
  })

  it('reflects live cart changes while open', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    renderDrawer()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })

    const dialog = screen.getByRole('dialog', { name: 'Carrito de compras' })
    expect(within(dialog).getByText('Hamburguesa')).toBeInTheDocument()

    act(() => {
      useCartStore.getState().addItem({ id: 2, nombre: 'Papas', precio: 0.1 }, 3)
    })
    expect(within(dialog).getByText('Papas')).toBeInTheDocument()

    await actor.click(
      within(dialog).getByRole('button', { name: 'Aumentar cantidad de Hamburguesa' }),
    )
    expect(within(dialog).getByRole('spinbutton', { name: 'Cantidad de Hamburguesa' })).toHaveValue(
      2,
    )
  })

  it('closes the drawer from the Iniciar checkout link without changing the cart', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    renderDrawer()

    act(() => {
      useUiStore.getState().openCartDrawer()
    })

    const dialog = screen.getByRole('dialog', { name: 'Carrito de compras' })
    const link = within(dialog).getByRole('link', { name: 'Iniciar checkout' })
    expect(link).toHaveAttribute('href', '/checkout')

    await actor.click(link)

    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useCartStore.getState().items).toHaveLength(1)
    expect(useCartStore.getState().totalItems()).toBe(2)
  })
})
