import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createIngredient, deleteIngredient, updateIngredient } from '@/shared/api'

import {
  CATALOG_ALLERGENS_QUERY_KEY,
  INGREDIENTS_QUERY_KEY,
  useCreateIngredient,
  useDeleteIngredient,
  useUpdateIngredient,
} from './use-ingredients'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    createIngredient: vi.fn(),
    updateIngredient: vi.fn(),
    deleteIngredient: vi.fn(),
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

describe('ingredients mutations invalidations', () => {
  it('invalidates ingredientes, catalogo.alergenos and productos on create, update and delete', async () => {
    vi.mocked(createIngredient).mockResolvedValue({ id: 1, nombre: 'Queso', es_alergeno: true })
    vi.mocked(updateIngredient).mockResolvedValue({ id: 1, nombre: 'Queso!', es_alergeno: true })
    vi.mocked(deleteIngredient).mockResolvedValue(undefined)
    const { invalidateSpy, wrapper } = setup()

    const { result } = renderHook(
      () => ({
        create: useCreateIngredient(),
        update: useUpdateIngredient(),
        remove: useDeleteIngredient(),
      }),
      { wrapper },
    )

    await act(async () => {
      await result.current.create.mutateAsync({ nombre: 'Queso', es_alergeno: true })
    })
    await act(async () => {
      await result.current.update.mutateAsync({
        id: 1,
        payload: { nombre: 'Queso!', es_alergeno: true },
      })
    })
    await act(async () => {
      await result.current.remove.mutateAsync(1)
    })

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: INGREDIENTS_QUERY_KEY })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: CATALOG_ALLERGENS_QUERY_KEY })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(
      invalidateSpy.mock.calls.filter(
        ([arg]) => JSON.stringify(arg?.queryKey) === JSON.stringify(['productos']),
      ),
    ).toHaveLength(3)
  })
})
