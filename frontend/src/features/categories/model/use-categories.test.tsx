import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createCategory, deleteCategory, updateCategory } from '@/shared/api'

import {
  CATEGORIES_QUERY_KEY,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from './use-categories'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
  }
})

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: 0 } } })
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { invalidateSpy, wrapper }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('categories mutations invalidations', () => {
  it('invalidates categorias and productos on create, update and delete', async () => {
    vi.mocked(createCategory).mockResolvedValue({ id: 1, nombre: 'Pizzas', padre_id: null })
    vi.mocked(updateCategory).mockResolvedValue({ id: 1, nombre: 'Pizzas!', padre_id: null })
    vi.mocked(deleteCategory).mockResolvedValue(undefined)
    const { invalidateSpy, wrapper } = setup()

    const { result } = renderHook(
      () => ({
        create: useCreateCategory(),
        update: useUpdateCategory(),
        remove: useDeleteCategory(),
      }),
      { wrapper },
    )

    await act(async () => {
      await result.current.create.mutateAsync({ nombre: 'Pizzas', padre_id: null })
    })
    await act(async () => {
      await result.current.update.mutateAsync({
        id: 1,
        payload: { nombre: 'Pizzas!', padre_id: null },
      })
    })
    await act(async () => {
      await result.current.remove.mutateAsync(1)
    })

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: CATEGORIES_QUERY_KEY })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(
      invalidateSpy.mock.calls.filter(
        ([arg]) => JSON.stringify(arg?.queryKey) === JSON.stringify(['productos']),
      ),
    ).toHaveLength(3)
  })
})
