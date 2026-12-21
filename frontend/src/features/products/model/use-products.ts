import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createProduct,
  deleteProduct,
  getProduct,
  getProducts,
  replaceProductCategories,
  replaceProductIngredients,
  updateProduct,
  updateProductAvailability,
  updateProductStock,
  type ManagementProductDetail,
  type ManagementProductSummary,
  type ProductCategoriesReplacePayload,
  type ProductCreatePayload,
  type ProductIngredientsReplacePayload,
  type ProductListParams,
  type ProductStockPayload,
  type ProductUpdatePayload,
  type PublicProductDetail,
  type PublicProductSummary,
} from '@/shared/api'

export const PRODUCTS_QUERY_KEY = ['productos'] as const

export function productsListQuery<T = PublicProductSummary>(params: ProductListParams = {}) {
  return queryOptions({
    queryKey: [...PRODUCTS_QUERY_KEY, 'list', params] as const,
    queryFn: () => getProducts<T>(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function productDetailQuery<T = PublicProductDetail>(id: number, incluirEliminados = false) {
  return queryOptions({
    queryKey: [...PRODUCTS_QUERY_KEY, 'detail', id, { incluirEliminados }] as const,
    queryFn: () => getProduct<T>(id, { incluir_eliminados: incluirEliminados }),
    enabled: Number.isInteger(id) && id > 0,
    staleTime: 30_000,
  })
}

export function useProducts(params: ProductListParams = {}) {
  return useQuery(productsListQuery<PublicProductSummary>(params))
}

export function useManagementProducts(params: ProductListParams = {}) {
  return useQuery(productsListQuery<ManagementProductSummary>(params))
}

export function useProduct(id: number, incluirEliminados = false) {
  return useQuery(productDetailQuery<PublicProductDetail>(id, incluirEliminados))
}

export function useManagementProduct(id: number, incluirEliminados = false) {
  return useQuery(productDetailQuery<ManagementProductDetail>(id, incluirEliminados))
}

function invalidateProducts(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ProductCreatePayload) => createProduct(payload),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ProductUpdatePayload }) => updateProduct(id, payload),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useDeleteProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteProduct(id),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useReplaceProductCategories() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ProductCategoriesReplacePayload }) =>
      replaceProductCategories(id, payload),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useReplaceProductIngredients() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ProductIngredientsReplacePayload }) =>
      replaceProductIngredients(id, payload),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useUpdateProductAvailability() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, disponible }: { id: number; disponible: boolean }) =>
      updateProductAvailability(id, { disponible }),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}

export function useUpdateProductStock() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ProductStockPayload }) =>
      updateProductStock(id, payload),
    onSuccess: async () => {
      await invalidateProducts(queryClient)
    },
  })
}
