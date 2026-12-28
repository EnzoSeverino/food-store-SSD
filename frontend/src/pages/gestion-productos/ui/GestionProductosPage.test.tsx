import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { GestionProductosPage } from './GestionProductosPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getManagementProducts: vi.fn(),
    getManagementProduct: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deleteProduct: vi.fn(),
    getCategories: vi.fn(),
    getIngredients: vi.fn(),
  }
})

import {
  createProduct,
  deleteProduct,
  getCategories,
  getIngredients,
  getManagementProduct,
  getManagementProducts,
  updateProduct,
} from '@/shared/api'

const mockedGetProducts = vi.mocked(getManagementProducts)
const mockedGetProduct = vi.mocked(getManagementProduct)
const mockedCreateProduct = vi.mocked(createProduct)
const mockedUpdateProduct = vi.mocked(updateProduct)
const mockedDeleteProduct = vi.mocked(deleteProduct)
const mockedGetCategories = vi.mocked(getCategories)
const mockedGetIngredients = vi.mocked(getIngredients)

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

const detail = {
  ...listPage.items[0],
  categorias: [{ id: 10, nombre: 'Pizzas', es_principal: true }],
  ingredientes: [{ id: 20, nombre: 'Queso', es_alergeno: true, es_removible: true }],
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <GestionProductosPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...view, queryClient }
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
  mockedGetProduct.mockResolvedValue(detail as never)
  mockedGetCategories.mockResolvedValue([
    { id: 10, nombre: 'Pizzas', padre_id: null, subcategories: [] },
  ])
  mockedGetIngredients.mockResolvedValue({
    items: [{ id: 20, nombre: 'Queso', es_alergeno: true }],
    total: 1,
    skip: 0,
    limit: 100,
  })
})

describe('GestionProductosPage', () => {
  it('renders products list', async () => {
    renderPage()

    expect(await screen.findByText('Pizza')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument()
  })

  it('creates a product', async () => {
    mockedGetProducts
      .mockResolvedValueOnce({ items: [], total: 0, skip: 0, limit: 10 })
      .mockResolvedValueOnce(listPage)
    mockedCreateProduct.mockResolvedValue(detail as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('No hay productos.')

    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }))
    await user.type(screen.getByLabelText('Nombre'), 'Pizza')
    await user.type(screen.getByLabelText('Descripción'), 'Muzzarella')
    await user.type(screen.getByLabelText('URL de imagen'), 'https://img.test/pizza.png')
    await user.type(screen.getByLabelText('Precio base'), '1200')
    await user.clear(screen.getByLabelText('Stock inicial'))
    await user.type(screen.getByLabelText('Stock inicial'), '5')
    await user.click(screen.getByLabelText('Pizzas'))
    await user.click(screen.getByLabelText('Queso (alérgeno)'))
    await user.click(screen.getByRole('button', { name: 'Crear producto' }))

    await waitFor(() => expect(mockedCreateProduct).toHaveBeenCalled())
    expect(mockedCreateProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Pizza',
        precio_base: 1200,
        stock_cantidad: 5,
        categorias: [{ categoria_id: 10, es_principal: true }],
        ingredientes: [{ ingrediente_id: 20, es_removible: true }],
      }),
    )
  })

  it('updates a product', async () => {
    mockedUpdateProduct.mockResolvedValue({ ...detail, nombre: 'Pizza grande' } as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Editar Pizza' }))
    await screen.findByDisplayValue('Pizza')
    const nameInput = screen.getByLabelText('Nombre')
    await user.clear(nameInput)
    await user.type(nameInput, 'Pizza grande')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(mockedUpdateProduct).toHaveBeenCalled())
    expect(mockedUpdateProduct).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ nombre: 'Pizza grande' }),
    )
  })

  it('deletes a product after confirmation', async () => {
    mockedGetProducts
      .mockResolvedValueOnce(listPage)
      .mockResolvedValueOnce({ items: [], total: 0, skip: 0, limit: 10 })
    mockedDeleteProduct.mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Eliminar Pizza' }))
    expect(screen.getByText(/¿Seguro que querés eliminar el producto/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(mockedDeleteProduct).toHaveBeenCalledWith(1))
  })

  it('shows API error on create', async () => {
    mockedGetProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 })
    mockedCreateProduct.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Duplicate',
      }),
    )
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('No hay productos.')

    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }))
    await user.type(screen.getByLabelText('Nombre'), 'Pizza')
    await user.type(screen.getByLabelText('Descripción'), 'Muzzarella')
    await user.type(screen.getByLabelText('URL de imagen'), 'https://img.test/pizza.png')
    await user.type(screen.getByLabelText('Precio base'), '1200')
    await user.click(screen.getByRole('button', { name: 'Crear producto' }))

    expect(await screen.findByText('Duplicate')).toBeInTheDocument()
  })

  it('disables submit while edit detail is loading and on error', async () => {
    let resolveDetail: (value: never) => void = () => undefined
    mockedGetProduct.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDetail = resolve
        }),
    )
    const user = userEvent.setup()
    const { queryClient } = renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Editar Pizza' }))
    expect(screen.getByText('Cargando producto...')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()

    resolveDetail(detail as never)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled(),
    )

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    queryClient.removeQueries({ queryKey: ['productos', 'management', 'detail', 1] })
    mockedGetProduct.mockRejectedValueOnce(new Error('network'))
    await user.click(screen.getByRole('button', { name: 'Editar Pizza' }))

    expect(
      await screen.findByText('No se pudo cargar el detalle del producto.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('does not validate stock_cantidad in edit mode', async () => {
    mockedGetProducts.mockResolvedValueOnce({
      ...listPage,
      items: [{ ...listPage.items[0], stock_cantidad: -5 }],
    })
    mockedGetProduct.mockResolvedValueOnce({ ...detail, stock_cantidad: -5 } as never)
    mockedUpdateProduct.mockResolvedValueOnce({ ...detail, nombre: 'Pizza Editada' } as never)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Editar Pizza' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled(),
    )
    const nameInput = screen.getByLabelText('Nombre')
    await user.clear(nameInput)
    await user.type(nameInput, 'Pizza Editada')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(mockedUpdateProduct).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ nombre: 'Pizza Editada' }),
      ),
    )
  })

  it('does not overwrite dirty edit form fields on background refetch', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Editar Pizza' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled(),
    )

    const nameInput = screen.getByLabelText('Nombre')
    await user.clear(nameInput)
    await user.type(nameInput, 'Borrador local')

    mockedGetProduct.mockResolvedValueOnce({ ...detail, nombre: 'Pizza Remota' } as never)
    await queryClient.invalidateQueries({ queryKey: ['productos', 'management', 'detail', 1] })

    await waitFor(() => expect(mockedGetProduct).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Borrador local')
  })

  it('filters by category and availability resetting skip to 0', async () => {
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

    await chooseSelectOption(user, screen.getByLabelText('Categoría'), 'Pizzas')
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: 0, categoria: 10 }),
        { signal: expect.any(AbortSignal) },
      ),
    )

    await chooseSelectOption(user, screen.getByLabelText('Estado'), 'No disponibles')
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ skip: 0, categoria: 10, disponible: false }),
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('searches and paginates ingredients inside ProductForm', async () => {
    mockedGetIngredients
      .mockResolvedValueOnce({
        items: [{ id: 20, nombre: 'Queso', es_alergeno: true }],
        total: 2,
        skip: 0,
        limit: 100,
      })
      .mockResolvedValueOnce({
        items: [{ id: 21, nombre: 'Albahaca', es_alergeno: false }],
        total: 2,
        skip: 1,
        limit: 100,
      })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza')

    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }))
    expect(await screen.findByLabelText('Queso (alérgeno)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cargar más ingredientes' }))
    expect(await screen.findByLabelText('Albahaca')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Buscar ingrediente'), 'alba')
    expect(screen.getByLabelText('Albahaca')).toBeInTheDocument()
    expect(screen.queryByLabelText('Queso (alérgeno)')).not.toBeInTheDocument()
  })
})
