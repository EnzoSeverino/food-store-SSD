import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

import { QUICK_ADD_COOLDOWN_MS } from '../model/use-catalog-controller'
import { HomePage } from './HomePage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getProducts: vi.fn(),
    getCategories: vi.fn(),
    getCatalogAllergens: vi.fn(),
    getPublicConfiguracion: vi.fn(),
  }
})

import {
  getCatalogAllergens,
  getCategories,
  getProducts,
  getPublicConfiguracion,
} from '@/shared/api'

const mockedGetProducts = vi.mocked(getProducts)
const mockedGetCategories = vi.mocked(getCategories)
const mockedGetCatalogAllergens = vi.mocked(getCatalogAllergens)
const mockedGetPublicConfiguracion = vi.mocked(getPublicConfiguracion)

const emptyPublicConfig = {
  costo_envio: 0,
  horario_atencion: '',
  mensaje_sistema: '',
  zona_entrega: '',
}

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
  resetStores()
  vi.clearAllMocks()
  mockedGetProducts.mockResolvedValue(productsPage)
  mockedGetCategories.mockResolvedValue([
    { id: 1, nombre: 'Pizzas', padre_id: null, subcategories: [] },
  ])
  mockedGetCatalogAllergens.mockResolvedValue([{ id: 7, nombre: 'Maní' }])
  mockedGetPublicConfiguracion.mockResolvedValue(emptyPublicConfig)
})

afterEach(() => {
  vi.useRealTimers()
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
        { signal: expect.any(AbortSignal) },
      )
    })
  })

  it('applies category and allergen filters', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await chooseSelectOption(user, screen.getByLabelText('Categoría'), 'Pizzas')
    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoria: 1, skip: 0 }),
        { signal: expect.any(AbortSignal) },
      )
    })

    await user.click(screen.getByLabelText('Maní'))
    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ excluir_alergenos: '7', skip: 0 }),
        { signal: expect.any(AbortSignal) },
      )
    })
    expect(mockedGetCatalogAllergens).toHaveBeenCalled()
  })

  it('syncs root category chips with the category select', async () => {
    mockedGetCategories.mockResolvedValue([
      {
        id: 1,
        nombre: 'Pizzas',
        padre_id: null,
        subcategories: [{ id: 10, nombre: 'Especiales', padre_id: 1, subcategories: [] }],
      },
      { id: 2, nombre: 'Bebidas', padre_id: null, subcategories: [] },
    ])
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    const todosChip = await screen.findByRole('button', { name: 'Todos' })
    const pizzasChip = screen.getByRole('button', { name: 'Pizzas' })
    const bebidasChip = screen.getByRole('button', { name: 'Bebidas' })

    expect(todosChip).toHaveAttribute('aria-pressed', 'true')
    expect(pizzasChip).toHaveAttribute('aria-pressed', 'false')

    await user.click(bebidasChip)

    expect(bebidasChip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Categoría')).toHaveAttribute('data-value', '2')
    await waitFor(() => {
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoria: 2, skip: 0 }),
        { signal: expect.any(AbortSignal) },
      )
    })

    await user.click(todosChip)
    expect(todosChip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Categoría')).toHaveAttribute('data-value', '')
  })

  it('shows empty state', async () => {
    mockedGetProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 12 })
    renderPage()

    expect(await screen.findByText('No encontramos productos')).toBeInTheDocument()
  })

  it('shows error state', async () => {
    mockedGetProducts.mockRejectedValue(new Error('boom'))
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los productos',
    )
  })

  it('does not fetch products when price range is invalid', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Pizza Margarita')

    await user.type(screen.getByLabelText('Precio mín.'), '500')
    await waitFor(() =>
      expect(mockedGetProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ precio_min: 500 }),
        { signal: expect.any(AbortSignal) },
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
        { signal: expect.any(AbortSignal) },
      )
    })
  })
})

describe('HomePage public configuration', () => {
  it('renders banner and pills when public configuration values are non-empty', async () => {
    mockedGetPublicConfiguracion.mockResolvedValue({
      costo_envio: 500,
      horario_atencion: 'Lun a Dom 10:00 a 23:00',
      mensaje_sistema: 'Envíos bonificados en pedidos mayores a $15.000',
      zona_entrega: 'Palermo y Belgrano',
    })
    renderPage()

    expect(
      await screen.findByText('Envíos bonificados en pedidos mayores a $15.000'),
    ).toBeInTheDocument()
    expect(screen.getByText('Palermo y Belgrano')).toBeInTheDocument()
    expect(screen.getByText('Lun a Dom 10:00 a 23:00')).toBeInTheDocument()
  })

  it('hides banner and pills when values are empty or whitespace', async () => {
    mockedGetPublicConfiguracion.mockResolvedValue({
      costo_envio: 500,
      horario_atencion: '   ',
      mensaje_sistema: '',
      zona_entrega: '  ',
    })
    renderPage()

    expect(await screen.findByText('Pizza Margarita')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('renders catalog cleanly without error alert or toast when public config fails', async () => {
    mockedGetPublicConfiguracion.mockRejectedValue(new Error('offline'))
    renderPage()

    expect(await screen.findByText('Pizza Margarita')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(useUiStore.getState().toasts).toHaveLength(0)
  })
})

describe('HomePage quick add and floating cart badge', () => {
  it('hides quick add for anonymous users and roles without cart access', async () => {
    const anonymous = renderPage()
    expect(await screen.findByText('Pizza Margarita')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Agregar Pizza Margarita al carrito' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver detalle' })).toHaveAttribute(
      'href',
      '/productos/1',
    )
    anonymous.unmount()

    resetStores()
    signInWith(['STOCK'])
    renderPage()
    expect(await screen.findByText('Pizza Margarita')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Agregar Pizza Margarita al carrito' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver detalle' })).toHaveAttribute(
      'href',
      '/productos/1',
    )
  })

  it('shows Ver detalle instead of quick add when product is unavailable or out of stock', async () => {
    signInWith(['CLIENT'])
    mockedGetProducts.mockResolvedValue({
      items: [
        { ...productsPage.items[0], id: 2, nombre: 'Sin stock', hay_stock: false },
        { ...productsPage.items[0], id: 3, nombre: 'No disp', disponible: false },
      ],
      total: 2,
      skip: 0,
      limit: 12,
    })
    renderPage()

    expect(await screen.findByText('Sin stock')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Agregar .* al carrito/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Ver detalle' })).toHaveLength(2)
  })

  it('adds 1 unit, shows toast, guards double-click with cooldown, and re-enables after cooldown', async () => {
    signInWith(['CLIENT'])
    renderPage()

    const addButton = await screen.findByRole('button', {
      name: 'Agregar Pizza Margarita al carrito',
    })

    vi.useFakeTimers()

    fireEvent.click(addButton)
    expect(addButton).toBeDisabled()
    fireEvent.click(addButton)

    const items = useCartStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      productoId: 1,
      cantidad: 1,
      personalizacion: null,
    })
    expect(useUiStore.getState().toasts).toHaveLength(1)
    expect(useUiStore.getState().toasts[0].message).toContain('Pizza Margarita')

    act(() => {
      vi.advanceTimersByTime(QUICK_ADD_COOLDOWN_MS)
    })

    expect(addButton).not.toBeDisabled()
  })

  it('shows quick add for ADMIN as well', async () => {
    signInWith(['ADMIN'])
    renderPage()

    expect(
      await screen.findByRole('button', { name: 'Agregar Pizza Margarita al carrito' }),
    ).toBeInTheDocument()
  })

  it('shows floating cart badge only when user has cart access and items, and shifts up for toasts', async () => {
    signInWith(['CLIENT'])
    renderPage()
    await screen.findByText('Pizza Margarita')

    expect(screen.queryByRole('link', { name: /Ver pedido/ })).not.toBeInTheDocument()

    act(() => {
      useCartStore.getState().addItem({ id: 1, nombre: 'Pizza Margarita', precio: 1200 }, 2)
    })

    const badgeLink = await screen.findByRole('link', { name: /Ver pedido/ })
    expect(badgeLink).toHaveAttribute('href', '/carrito')
    expect(normalizedText(badgeLink)).toContain('2 productos en carrito')
    expect(normalizedText(badgeLink)).toContain('$ 2.400,00')
    expect(badgeLink.parentElement).toHaveClass('bottom-6')

    act(() => {
      useUiStore.getState().pushToast({ message: 'Aviso', variant: 'success' })
    })

    expect(badgeLink.parentElement).toHaveClass('bottom-24')
  })

  it('hides floating cart badge for roles without cart access even if store has items', async () => {
    signInWith(['PEDIDOS'])
    useCartStore.getState().addItem({ id: 1, nombre: 'Pizza Margarita', precio: 1200 }, 1)
    renderPage()
    await screen.findByText('Pizza Margarita')

    expect(screen.queryByRole('link', { name: /Ver pedido/ })).not.toBeInTheDocument()
  })
})
