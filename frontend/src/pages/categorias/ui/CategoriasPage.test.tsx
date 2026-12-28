import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { CategoriasPage } from './CategoriasPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getCategories: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
  }
})

import { getCategories, createCategory, updateCategory, deleteCategory } from '@/shared/api'

const mockedGetCategories = vi.mocked(getCategories)
const mockedCreateCategory = vi.mocked(createCategory)
const mockedUpdateCategory = vi.mocked(updateCategory)
const mockedDeleteCategory = vi.mocked(deleteCategory)

const initialState = useAuthStore.getInitialState()

const tree = [
  {
    id: 1,
    nombre: 'Bebidas',
    padre_id: null,
    subcategories: [{ id: 2, nombre: 'Gaseosas', padre_id: 1, subcategories: [] }],
  },
]

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CategoriasPage />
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

describe('CategoriasPage', () => {
  it('renders the category tree', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    renderPage()

    expect(await screen.findByText('Bebidas')).toBeInTheDocument()
    expect(screen.getByText('Gaseosas')).toBeInTheDocument()
  })

  it('creates a root category', async () => {
    mockedGetCategories
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 1, nombre: 'Bebidas', padre_id: null, subcategories: [] }])
    mockedCreateCategory.mockResolvedValue({ id: 1, nombre: 'Bebidas', padre_id: null })

    const user = userEvent.setup()
    renderPage()

    await screen.findByText('No hay categorías todavía.')
    await user.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    await user.type(screen.getByLabelText('Nombre'), 'Bebidas')
    await user.click(screen.getByRole('button', { name: 'Crear categoría' }))

    await waitFor(() =>
      expect(mockedCreateCategory).toHaveBeenCalledWith({ nombre: 'Bebidas', padre_id: null }),
    )
    expect(await screen.findByText('Bebidas')).toBeInTheDocument()
  })

  it('shows validation error on duplicate name', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    mockedCreateCategory.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:foodstore:error:validation',
        title: 'Bad Request',
        errors: [
          {
            field: 'body.nombre',
            message: 'A category with this name already exists at the same level.',
          },
        ],
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Bebidas')

    await user.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    await user.type(screen.getByLabelText('Nombre'), 'Bebidas')
    await user.click(screen.getByRole('button', { name: 'Crear categoría' }))

    expect(
      await screen.findByText('A category with this name already exists at the same level.'),
    ).toBeInTheDocument()
  })

  it('shows conflict error when delete is blocked', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    mockedDeleteCategory.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Category has active child categories; reassign or remove them first.',
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Bebidas')

    await user.click(screen.getByRole('button', { name: 'Eliminar Bebidas' }))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(
      await screen.findByText(
        'No se puede eliminar la categoría porque tiene subcategorías activas. Reasignalas o eliminalas primero.',
      ),
    ).toBeInTheDocument()
  })

  it('shows guided empty state in side panel before selecting a category', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    renderPage()
    await screen.findByText('Bebidas')

    expect(screen.getByText('Panel de edición')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear categoría raíz' })).toBeInTheDocument()
  })

  it('edits a category from the side panel', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    mockedUpdateCategory.mockResolvedValue({ id: 1, nombre: 'Bebidas frías', padre_id: null })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Bebidas')

    await user.click(screen.getByRole('button', { name: 'Editar Bebidas' }))
    expect(screen.getByRole('heading', { name: 'Editar categoría: Bebidas' })).toBeInTheDocument()
    const input = screen.getByLabelText('Nombre')
    await user.clear(input)
    await user.type(input, 'Bebidas frías')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(mockedUpdateCategory).toHaveBeenCalledWith(1, {
        nombre: 'Bebidas frías',
        padre_id: null,
      }),
    )
  })

  it('preselects parent category when creating a subcategory', async () => {
    mockedGetCategories.mockResolvedValue(tree)
    mockedCreateCategory.mockResolvedValue({ id: 3, nombre: 'Aguas', padre_id: 1 })

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Bebidas')

    await user.click(screen.getByRole('button', { name: 'Agregar subcategoría a Bebidas' }))
    expect(screen.getByLabelText('Categoría padre')).toHaveAttribute('data-value', '1')
    await user.type(screen.getByLabelText('Nombre'), 'Aguas')
    await user.click(screen.getByRole('button', { name: 'Crear categoría' }))

    await waitFor(() =>
      expect(mockedCreateCategory).toHaveBeenCalledWith({ nombre: 'Aguas', padre_id: 1 }),
    )
  })
})
