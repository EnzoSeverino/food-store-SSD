import {
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  createIngredient,
  deleteIngredient,
  getCatalogAllergens,
  getIngredients,
  queryKeys,
  updateIngredient,
  type CatalogAllergen,
  type IngredientPayload,
} from '@/shared/api'

export const INGREDIENTS_QUERY_KEY = queryKeys.ingredientes.all
export const CATALOG_ALLERGENS_QUERY_KEY = queryKeys.catalogo.alergenos

export interface IngredientsListParams {
  skip: number
  limit: number
  es_alergeno?: boolean
}

export function ingredientsQuery(params: IngredientsListParams) {
  return queryOptions({
    queryKey: queryKeys.ingredientes.list({ ...params }),
    queryFn: ({ signal }) => getIngredients(params, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useIngredients(params: IngredientsListParams) {
  return useQuery(ingredientsQuery(params))
}

export function useInfiniteIngredients(limit = 100) {
  return useInfiniteQuery({
    queryKey: queryKeys.ingredientes.list({ infinite: true, limit }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getIngredients({ skip: pageParam, limit }, { signal }),
    getNextPageParam: (lastPage) => {
      const nextSkip = lastPage.skip + lastPage.items.length
      return nextSkip < lastPage.total ? nextSkip : undefined
    },
    staleTime: 30_000,
  })
}

export function catalogAllergensQuery() {
  return queryOptions<CatalogAllergen[]>({
    queryKey: CATALOG_ALLERGENS_QUERY_KEY,
    queryFn: ({ signal }) => getCatalogAllergens({ signal }),
    staleTime: 30_000,
  })
}

export function useCatalogAllergens() {
  return useQuery(catalogAllergensQuery())
}

async function invalidateIngredientQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: INGREDIENTS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: CATALOG_ALLERGENS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
  ])
}

export function useCreateIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: IngredientPayload) => createIngredient(payload),
    onSuccess: async () => {
      await invalidateIngredientQueries(queryClient)
    },
  })
}

export function useUpdateIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: IngredientPayload }) =>
      updateIngredient(id, payload),
    onSuccess: async () => {
      await invalidateIngredientQueries(queryClient)
    },
  })
}

export function useDeleteIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteIngredient(id),
    onSuccess: async () => {
      await invalidateIngredientQueries(queryClient)
    },
  })
}
