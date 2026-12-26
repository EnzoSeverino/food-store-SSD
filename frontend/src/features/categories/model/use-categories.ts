import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createCategory,
  deleteCategory,
  getCategories,
  queryKeys,
  updateCategory,
  type CategoryPayload,
} from '@/shared/api'

export const CATEGORIES_QUERY_KEY = queryKeys.categorias.all

export const categoriesQuery = queryOptions({
  queryKey: CATEGORIES_QUERY_KEY,
  queryFn: ({ signal }) => getCategories({ signal }),
  staleTime: 60_000,
})

export function useCategories() {
  return useQuery(categoriesQuery)
}

async function invalidateCategoryQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
  ])
}

export function useCreateCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CategoryPayload) => createCategory(payload),
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient)
    },
  })
}

export function useUpdateCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: CategoryPayload }) =>
      updateCategory(id, payload),
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient)
    },
  })
}

export function useDeleteCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteCategory(id),
    onSuccess: async () => {
      await invalidateCategoryQueries(queryClient)
    },
  })
}
