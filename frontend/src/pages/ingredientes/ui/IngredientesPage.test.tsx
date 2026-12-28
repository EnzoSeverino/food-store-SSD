import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { IngredientesPage } from './IngredientesPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getIngredients: vi.fn(),
    createIngredient: vi.fn(),
    updateIngredient: vi.fn(),
    deleteIngredient: vi.fn(),
  }
})

import { getIngredients, createIngredient, updateIngredient, deleteIngredient } from '@/shared/api'

const mockedGetIngredients = vi.mocked(getIngredients)
const mockedCreateIngredient = vi.mocked(createIngredient)
const mockedUpdateIngredient = vi.mocked(updateIngredient)
const mockedDeleteIngredient = vi.mocked(deleteIngredient)

const initialState = useAuthStore.getInitialState()

const page = {
  items: [
    { id: 1, nombre: 'Leche', es_alergeno: true },
    { id: 2, nombre: 'Harina', es_alergeno: false },
  ],
  total: 2,
  skip: 0,
  limit: 10,
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <IngredientesPage />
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
})

describe('IngredientesPage', () => {
  it('renders ingredient list with allergen badge', async () => {
    mockedGetIngredients.mockResolvedValue(page)
    renderPage()

    expect(await screen.findByText('Leche')).toBeInTheDocument()
    expect(screen.getByText('Harina')).toBeInTheDocument()
    expect(screen.getByText('Alérgeno')).toBeInTheDocument()
  })

  it('filters by allergen', async () => {
    mockedGetIngredients.mockResolvedValue(page)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Leche')

    mockedGetIngredients.mockResolvedValue({
      items: [{ id: 1, nombre: 'Leche', es_alergeno: true }],
      total: 1,
      skip: 0,
      limit: 10,
    })
    await chooseSelectOption(user, screen.getByLabelText('Filtro'), 'Solo alérgenos')

    await waitFor(() =>
      expect(mockedGetIngredients).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10, es_alergeno: true },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('creates an ingredient', async () => {
    mockedGetIngredients
      .mockResolvedValueOnce({ items: [], total: 0, skip: 0, limit: 10 })
      .mockResolvedValueOnce({
        items: [{ id: 1, nombre: 'Leche', es_alergeno: true }],
        total: 1,
        skip: 0,
        limit: 10,
      })
    mockedCreateIngredient.mockResolvedValue({ id: 1, nombre: 'Leche', es_alergeno: true })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('No hay ingredientes todavía.')

    await user.click(screen.getByRole('button', { name: 'Nuevo ingrediente' }))
    await user.type(screen.getByLabelText('Nombre'), 'Leche')
    await user.click(screen.getByLabelText('Es alérgeno'))
    await user.click(screen.getByRole('button', { name: 'Crear ingrediente' }))

    await waitFor(() =>
      expect(mockedCreateIngredient).toHaveBeenCalledWith({ nombre: 'Leche', es_alergeno: true }),
    )
    expect(await screen.findByText('Leche')).toBeInTheDocument()
  })

  it('shows duplicate name error', async () => {
    mockedGetIngredients.mockResolvedValue(page)
    mockedCreateIngredient.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'An ingredient with this name already exists.',
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Leche')

    await user.click(screen.getByRole('button', { name: 'Nuevo ingrediente' }))
    await user.type(screen.getByLabelText('Nombre'), 'Leche')
    await user.click(screen.getByRole('button', { name: 'Crear ingrediente' }))

    expect(await screen.findByText('Ya existe un ingrediente con ese nombre.')).toBeInTheDocument()
  })

  it('shows Spanish conflict message when deleting an ingredient in use', async () => {
    mockedGetIngredients.mockResolvedValue(page)
    mockedDeleteIngredient.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:ingredient-in-use',
        title: 'Conflict',
        detail: 'Ingredient has active associated products; remove it from those products first.',
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Leche')

    await user.click(screen.getByRole('button', { name: 'Eliminar Leche' }))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(
      await screen.findByText(
        'No se puede eliminar el ingrediente porque está asociado a productos activos. Quitalo de esos productos primero.',
      ),
    ).toBeInTheDocument()
  })

  it('updates an ingredient', async () => {
    mockedGetIngredients.mockResolvedValue(page)
    mockedUpdateIngredient.mockResolvedValue({ id: 1, nombre: 'Leche entera', es_alergeno: true })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Leche')

    await user.click(screen.getByRole('button', { name: 'Editar Leche' }))
    const input = screen.getByLabelText('Nombre')
    await user.clear(input)
    await user.type(input, 'Leche entera')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(mockedUpdateIngredient).toHaveBeenCalledWith(1, {
        nombre: 'Leche entera',
        es_alergeno: true,
      }),
    )
  })

  it('deletes an ingredient after confirmation', async () => {
    mockedGetIngredients
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ items: [page.items[1]], total: 1, skip: 0, limit: 10 })
    mockedDeleteIngredient.mockResolvedValue(undefined)

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Leche')

    await user.click(screen.getByRole('button', { name: 'Eliminar Leche' }))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(mockedDeleteIngredient).toHaveBeenCalledWith(1))
  })
})
