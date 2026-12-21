import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

import { CarritoPage } from './CarritoPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <CarritoPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetStores()
})

describe('CarritoPage', () => {
  it('renders the heading and the empty state with a catalog link', () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/')
  })

  it('renders the cart summary for the current store state', () => {
    useCartStore.getState().addItem({ id: 1, nombre: 'Hamburguesa', precio: 12.5 }, 2)
    renderPage()

    expect(screen.getByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.getByText('Hamburguesa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vaciar carrito' })).toBeInTheDocument()
  })
})
