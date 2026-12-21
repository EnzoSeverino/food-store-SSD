import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createIngredient,
  deleteIngredient,
  getIngredients,
  updateIngredient,
  type IngredientPayload,
} from '@/shared/api'

export const INGREDIENTS_QUERY_KEY = ['ingredientes'] as const

export interface IngredientsListParams {
  skip: number
  limit: number
  es_alergeno?: boolean
}

export function ingredientsQuery(params: IngredientsListParams) {
  return queryOptions({
    queryKey: [...INGREDIENTS_QUERY_KEY, params] as const,
    queryFn: () => getIngredients(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useIngredients(params: IngredientsListParams) {
  return useQuery(ingredientsQuery(params))
}

export function useCreateIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: IngredientPayload) => createIngredient(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: INGREDIENTS_QUERY_KEY })
    },
  })
}

export function useUpdateIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: IngredientPayload }) =>
      updateIngredient(id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: INGREDIENTS_QUERY_KEY })
    },
  })
}

export function useDeleteIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteIngredient(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: INGREDIENTS_QUERY_KEY })
    },
  })
}
