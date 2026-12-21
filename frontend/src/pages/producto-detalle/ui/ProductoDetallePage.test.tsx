import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

beforeEach(() => {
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
    expect(screen.getByText('Disponible')).toBeInTheDocument()
    expect(screen.queryByText(/stock_cantidad/i)).not.toBeInTheDocument()
  })

  it('renders not found state when request fails', async () => {
    mockedGetProduct.mockRejectedValue(new Error('not found'))
    renderPage('/productos/1')

    expect(await screen.findByRole('heading', { name: 'Producto no encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toBeInTheDocument()
  })

  it('renders not found state for invalid id', async () => {
    renderPage('/productos/abc')
    expect(await screen.findByRole('heading', { name: 'Producto no encontrado' })).toBeInTheDocument()
    expect(mockedGetProduct).not.toHaveBeenCalled()
  })
})
