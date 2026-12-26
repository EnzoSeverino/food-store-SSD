import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'

import { getManagementProduct, getManagementProducts, getProducts } from '@/shared/api'

import {
  managementProductDetailQuery,
  managementProductsListQuery,
  productDetailQuery,
  productsListQuery,
  useManagementProduct,
  useManagementProducts,
  useProducts,
} from './use-products'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getProducts: vi.fn(),
    getProduct: vi.fn(),
    getManagementProducts: vi.fn(),
    getManagementProduct: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deleteProduct: vi.fn(),
    replaceProductCategories: vi.fn(),
    replaceProductIngredients: vi.fn(),
    updateProductAvailability: vi.fn(),
    updateProductStock: vi.fn(),
  }
})

const mockedGetProducts = vi.mocked(getProducts)
const mockedGetManagementProducts = vi.mocked(getManagementProducts)
const mockedGetManagementProduct = vi.mocked(getManagementProduct)

function wrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('products hooks', () => {
  it('separates public and management query keys', () => {
    expect(productsListQuery({ skip: 0, limit: 20, busqueda: 'pizza' }).queryKey).toEqual([
      'productos',
      'public',
      'list',
      { skip: 0, limit: 20, busqueda: 'pizza' },
    ])
    expect(managementProductsListQuery({ skip: 0, limit: 20, busqueda: 'pizza' }).queryKey).toEqual(
      ['productos', 'management', 'list', { skip: 0, limit: 20, busqueda: 'pizza' }],
    )
    expect(productDetailQuery(5).queryKey).toEqual(['productos', 'public', 'detail', 5])
    expect(managementProductDetailQuery(5, true).queryKey).toEqual([
      'productos',
      'management',
      'detail',
      5,
      { incluirEliminados: true },
    ])
  })

  it('fetches public products list', async () => {
    mockedGetProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 20 })

    const { result } = renderHook(() => useProducts({ skip: 0, limit: 20 }), { wrapper: wrapper() })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetProducts).toHaveBeenCalledWith(
      { skip: 0, limit: 20 },
      { signal: expect.any(AbortSignal) },
    )
  })

  it('respects enabled: false in useProducts', () => {
    const { result } = renderHook(
      () => useProducts({ precio_min: 100, precio_max: 50 }, { enabled: false }),
      { wrapper: wrapper() },
    )

    expect(result.current.fetchStatus).toBe('idle')
    expect(mockedGetProducts).not.toHaveBeenCalled()
  })

  it('fetches management products and detail from /gestion/productos', async () => {
    mockedGetManagementProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 })
    mockedGetManagementProduct.mockResolvedValue({
      id: 7,
      nombre: 'Pizza',
      descripcion: 'Desc',
      imagen_url: 'https://img.test/p.png',
      precio_base: 100,
      disponible: true,
      stock_cantidad: 4,
      hay_stock: true,
      deleted_at: null,
      categorias: [],
      ingredientes: [],
    })

    const { result: listResult } = renderHook(
      () => useManagementProducts({ skip: 0, limit: 10, incluir_eliminados: true }),
      { wrapper: wrapper() },
    )
    const { result: detailResult } = renderHook(() => useManagementProduct(7, true), {
      wrapper: wrapper(),
    })

    await waitFor(() => expect(listResult.current.isSuccess).toBe(true))
    await waitFor(() => expect(detailResult.current.isSuccess).toBe(true))
    expect(mockedGetManagementProducts).toHaveBeenCalledWith(
      {
        skip: 0,
        limit: 10,
        incluir_eliminados: true,
      },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedGetManagementProduct).toHaveBeenCalledWith(
      7,
      { incluir_eliminados: true },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedGetProducts).not.toHaveBeenCalled()
  })
})
