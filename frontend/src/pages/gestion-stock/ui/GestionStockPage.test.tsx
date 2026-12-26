import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { GestionStockPage } from './GestionStockPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getManagementProducts: vi.fn(),
    updateProductStock: vi.fn(),
    updateProductAvailability: vi.fn(),
  }
})

import { getManagementProducts, updateProductAvailability, updateProductStock } from '@/shared/api'

const mockedGetProducts = vi.mocked(getManagementProducts)
const mockedUpdateStock = vi.mocked(updateProductStock)
const mockedUpdateAvailability = vi.mocked(updateProductAvailability)

const initialState = useAuthStore.getInitialState()

const listPage = {
  items: [
    {
      id: 1,
      nombre: 'Pizza',
      descripcion: 'Muzzarella',
      imagen_url: 'https://img.test/pizza.png',
      precio_base: 1200,
      disponible: true,
      stock_cantidad: 5,
      hay_stock: true,
      deleted_at: null,
    },
  ],
  total: 1,
  skip: 0,
  limit: 10,
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <GestionStockPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  useAuthStore.setState({
    accessToken: 'access-token',
    user: { id: 10, nombre: 'Stock', email: 'stock@example.com', roles: ['STOCK'] },
  })
  vi.clearAllMocks()
  mockedGetProducts.mockResolvedValue(listPage)
})

describe('GestionStockPage', () => {
  it('renders stock list', async () => {
    renderPage()

    expect(await screen.findByText('Pizza')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aplicar ajuste de stock para Pizza' })).toBeInTheDocument()
  })

  it('adjusts stock with increment', async () => {
    mockedUpdateStock.mockResolvedValue({ ...listPage.items[0], stock_cantidad: 8 } as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.type(screen.getByLabelText('Cantidad'), '3')
    await user.click(screen.getByRole('button', { name: 'Aplicar ajuste de stock para Pizza' }))

    await waitFor(() =>
      expect(mockedUpdateStock).toHaveBeenCalledWith(1, { cantidad: 3, operacion: 'incremento' }),
    )
  })

  it('shows conflict when stock would become negative', async () => {
    mockedUpdateStock.mockRejectedValue(
      new ApiError({ status: 409, type: 'urn:foodstore:error:conflict', title: 'Conflict', detail: 'Stock would become negative.' }),
    )
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.type(screen.getByLabelText('Cantidad'), '-10')
    await user.click(screen.getByRole('button', { name: 'Aplicar ajuste de stock para Pizza' }))

    expect(await screen.findByText('Stock would become negative.')).toBeInTheDocument()
  })

  it('toggles availability', async () => {
    mockedUpdateAvailability.mockResolvedValue({ ...listPage.items[0], disponible: false } as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Cambiar disponibilidad de Pizza' }))

    await waitFor(() => expect(mockedUpdateAvailability).toHaveBeenCalledWith(1, { disponible: false }))
  })
})
