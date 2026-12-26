import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

import { ProductoDetallePage } from './ProductoDetallePage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getProduct: vi.fn(),
  }
})

import { getProduct } from '@/shared/api'

const mockedGetProduct = vi.mocked(getProduct)

const detail = {
  id: 1,
  nombre: 'Pizza Margarita',
  descripcion: 'Clásica',
  imagen_url: 'https://img.test/pizza.png',
  precio_base: 1200,
  disponible: true,
  hay_stock: true,
  categorias: [{ id: 2, nombre: 'Pizzas', es_principal: true }],
  ingredientes: [
    { id: 10, nombre: 'Mozzarella', es_alergeno: true, es_removible: false },
    { id: 11, nombre: 'Tomate', es_alergeno: false, es_removible: true },
  ],
}

function renderPage(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/productos/:id" element={<ProductoDetallePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function signInWith(roles: Role[]) {
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
      { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
    )
}

function normalizedText(element: HTMLElement): string {
  return (element.textContent ?? '').replace(/\u00a0/g, ' ').trim()
}

beforeEach(() => {
  resetStores()
  vi.clearAllMocks()
})

describe('ProductoDetallePage', () => {
  it('renders product detail with allergen badges', async () => {
    mockedGetProduct.mockResolvedValue(detail as never)
    renderPage('/productos/1')

    expect(await screen.findByRole('heading', { name: 'Pizza Margarita' })).toBeInTheDocument()
    expect(screen.getByText('Pizzas · Principal')).toBeInTheDocument()
    expect(screen.getByText('Mozzarella')).toBeInTheDocument()
    expect(screen.getByText('(alérgeno)')).toBeInTheDocument()
    expect(screen.queryByText('⚠')).not.toBeInTheDocument()
    expect(screen.getByText('Disponible')).toBeInTheDocument()
    expect(screen.queryByText(/stock_cantidad/i)).not.toBeInTheDocument()
    expect(
      screen.getByText((_, element) =>
        element ? normalizedText(element as HTMLElement) === '$ 1.200,00' : false,
      ),
    ).toBeInTheDocument()
  })

  it('lets an authenticated client add the product with quantity and exclusions', async () => {
    const actor = userEvent.setup()
    mockedGetProduct.mockResolvedValue(detail as never)
    signInWith(['CLIENT'])
    renderPage('/productos/1')

    expect(await screen.findByRole('heading', { name: 'Pizza Margarita' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Mozzarella' })).not.toBeInTheDocument()

    await actor.clear(screen.getByLabelText('Cantidad'))
    await actor.type(screen.getByLabelText('Cantidad'), '2')
    await actor.click(screen.getByRole('checkbox', { name: 'Tomate' }))
    await actor.click(screen.getByRole('button', { name: 'Agregar al carrito' }))

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      productoId: 1,
      cantidad: 2,
      personalizacion: { exclusiones: [11], exclusionesNombres: { 11: 'Tomate' } },
    })
  })

  it('disables add to cart when the product is unavailable or out of stock', async () => {
    mockedGetProduct.mockResolvedValue({ ...detail, hay_stock: false } as never)
    signInWith(['CLIENT'])
    renderPage('/productos/1')

    expect(await screen.findByRole('button', { name: 'Agregar al carrito' })).toBeDisabled()
  })

  it('does not offer add to cart to anonymous users', async () => {
    mockedGetProduct.mockResolvedValue(detail as never)
    renderPage('/productos/1')

    expect(await screen.findByRole('heading', { name: 'Pizza Margarita' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar al carrito' })).not.toBeInTheDocument()
  })

  it('does not offer add to cart to roles without cart access', async () => {
    mockedGetProduct.mockResolvedValue(detail as never)
    signInWith(['STOCK'])
    renderPage('/productos/1')

    expect(await screen.findByRole('heading', { name: 'Pizza Margarita' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar al carrito' })).not.toBeInTheDocument()
  })

  it('renders not found state when request fails', async () => {
    mockedGetProduct.mockRejectedValue(new Error('not found'))
    renderPage('/productos/1')

    expect(
      await screen.findByRole('heading', { name: 'Producto no encontrado' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toBeInTheDocument()
  })

  it('renders not found state for invalid id', async () => {
    renderPage('/productos/abc')
    expect(
      await screen.findByRole('heading', { name: 'Producto no encontrado' }),
    ).toBeInTheDocument()
    expect(mockedGetProduct).not.toHaveBeenCalled()
  })
})
