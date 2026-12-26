import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { HomePage } from './HomePage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getProducts: vi.fn(),
    getCategories: vi.fn(),
    getCatalogAllergens: vi.fn(),
  }
})

import { getCatalogAllergens, getCategories, getProducts } from '@/shared/api'

const mockedGetProducts = vi.mocked(getProducts)
const mockedGetCategories = vi.mocked(getCategories)
const mockedGetCatalogAllergens = vi.mocked(getCatalogAllergens)

const productsPage = {
  items: [
    {
      id: 1,
      nombre: 'Pizza Margarita',
      descripcion: 'Clásica con tomate y mozzarella',
      imagen_url: 'https://img.test/pizza.png',
      precio_base: 1200,
      disponible: true,
      hay_stock: true,
    },
  ],
  total: 1,
  skip: 0,
  limit: 12,
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetProducts.mockResolvedValue(productsPage)
  mockedGetCategories.mockResolvedValue([{ id: 1, nombre: 'Pizzas', padre_id: null, subcategories: [] }])
  mockedGetCatalogAllergens.mockResolvedValue([{ id: 7, nombre: 'Maní' }])
})

describe('HomePage catalog', () => {
  it('renders products and search/filter controls', async () => {
    renderPage()

    expect(await screen.findByText('Pizza Margarita')).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar')).toBeInTheDocument()
    expect(screen.getByLabelText('Categoría')).toBeInTheDocument()
    expect(screen.getByText('Excluir alérgenos')).toBeInTheDocument()
    expect(screen.getByText('Disponible')).toBeInTheDocument()
  })

  it('sends debounced search term', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await user.type(screen.getByLabelText('Buscar'), 'piz')

    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ busqueda: 'piz', skip: 0, limit: 12 }),
      )
    })
  })

  it('applies category and allergen filters', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await user.selectOptions(screen.getByLabelText('Categoría'), '1')
    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(expect.objectContaining({ categoria: 1, skip: 0 }))
    })

    await user.click(screen.getByLabelText('Maní'))
    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ excluir_alergenos: '7', skip: 0 }),
      )
    })
    expect(mockedGetCatalogAllergens).toHaveBeenCalled()
  })

  it('shows empty state', async () => {
    mockedGetProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 12 })
    renderPage()

    expect(await screen.findByText('No encontramos productos')).toBeInTheDocument()
  })

  it('shows error state', async () => {
    mockedGetProducts.mockRejectedValue(new Error('boom'))
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar los productos')
  })

  it('does not fetch products when price range is invalid', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await user.type(screen.getByLabelText('Precio mín.'), '500')
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ precio_min: 500 }),
      ),
    )
    mockedGetProducts.mockClear()

    await user.type(screen.getByLabelText('Precio máx.'), '100')

    expect(await screen.findByRole('alert')).toHaveTextContent('El rango de precios no es válido.')
    expect(mockedGetProducts).not.toHaveBeenCalled()
  })

  it('sorts excluded allergen ids before serializing excluir_alergenos', async () => {
    mockedGetCatalogAllergens.mockResolvedValue([
      { id: 9, nombre: 'Gluten' },
      { id: 2, nombre: 'Lácteos' },
    ])
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await user.click(screen.getByLabelText('Gluten'))
    await user.click(screen.getByLabelText('Lácteos'))

    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ excluir_alergenos: '2,9', skip: 0 }),
      )
    })
  })
})
