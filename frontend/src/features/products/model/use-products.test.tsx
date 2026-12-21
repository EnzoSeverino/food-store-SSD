import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'

import { getProducts } from '@/shared/api'

import { productsListQuery, useProducts } from './use-products'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getProducts: vi.fn(),
    getProduct: vi.fn(),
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
  it('builds a stable list query key with params', () => {
    expect(productsListQuery({ skip: 0, limit: 20, busqueda: 'pizza' }).queryKey).toEqual([
      'productos',
      'list',
      { skip: 0, limit: 20, busqueda: 'pizza' },
    ])
  })

  it('fetches products list', async () => {
    mockedGetProducts.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 20 })

    const { result } = renderHook(() => useProducts({ skip: 0, limit: 20 }), { wrapper: wrapper() })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetProducts).toHaveBeenCalledWith({ skip: 0, limit: 20 })
  })
})
