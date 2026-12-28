import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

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
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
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
    expect(
      screen.getByRole('button', { name: 'Aplicar ajuste de stock para Pizza' }),
    ).toBeInTheDocument()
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
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Stock would become negative.',
      }),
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

    await waitFor(() =>
      expect(mockedUpdateAvailability).toHaveBeenCalledWith(1, { disponible: false }),
    )
  })

  it('adjusts stock with quick stepper buttons +1 and -1', async () => {
    mockedUpdateStock.mockResolvedValue({ ...listPage.items[0], stock_cantidad: 6 } as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Sumar 1 al stock de Pizza' }))
    await waitFor(() =>
      expect(mockedUpdateStock).toHaveBeenCalledWith(1, { cantidad: 1, operacion: 'incremento' }),
    )

    await user.click(screen.getByRole('button', { name: 'Restar 1 al stock de Pizza' }))
    await waitFor(() =>
      expect(mockedUpdateStock).toHaveBeenCalledWith(1, { cantidad: -1, operacion: 'incremento' }),
    )
  })

  it('disables -1 button when stock is zero and blocks both while PATCH is pending', async () => {
    mockedGetProducts.mockResolvedValueOnce({
      ...listPage,
      items: [{ ...listPage.items[0], stock_cantidad: 0, hay_stock: false }],
    })
    let resolvePatch: (value: never) => void = () => undefined
    mockedUpdateStock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePatch = resolve
        }),
    )
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    const minusBtn = screen.getByRole('button', { name: 'Restar 1 al stock de Pizza' })
    const plusBtn = screen.getByRole('button', { name: 'Sumar 1 al stock de Pizza' })
    expect(minusBtn).toBeDisabled()
    expect(plusBtn).toBeEnabled()
    expect(screen.getByText('Sin stock')).toBeInTheDocument()

    await user.click(plusBtn)
    expect(minusBtn).toBeDisabled()
    expect(plusBtn).toBeDisabled()

    resolvePatch({ ...listPage.items[0], stock_cantidad: 1 } as never)
    await waitFor(() => expect(plusBtn).toBeEnabled())
  })

  it('filters by availability and debounced search resetting skip to 0', async () => {
    mockedGetProducts.mockResolvedValue({
      items: listPage.items,
      total: 25,
      skip: 0,
      limit: 10,
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: 10, limit: 10 }),
        { signal: expect.any(AbortSignal) },
      ),
    )

    await chooseSelectOption(user, screen.getByLabelText('Disponibilidad'), 'Disponibles')
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: 0, disponible: true }),
        { signal: expect.any(AbortSignal) },
      ),
    )

    await user.type(screen.getByLabelText('Buscar'), 'muzza')
    await waitFor(
      () =>
        expect(mockedGetProducts).toHaveBeenLastCalledWith(
          expect.objectContaining({ skip: 0, disponible: true, busqueda: 'muzza' }),
          { signal: expect.any(AbortSignal) },
        ),
      { timeout: 2000 },
    )
  })
})
