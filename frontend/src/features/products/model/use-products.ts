import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createProduct,
  deleteProduct,
  getManagementProduct,
  getManagementProducts,
  getProduct,
  getProducts,
  queryKeys,
  replaceProductCategories,
  replaceProductIngredients,
  updateProduct,
  updateProductAvailability,
  updateProductStock,
  type ProductCategoriesReplacePayload,
  type ProductCreatePayload,
  type ProductIngredientsReplacePayload,
  type ProductListParams,
  type ProductStockPayload,
  type ProductUpdatePayload,
  type PublicProductDetail,
  type PublicProductSummary,
} from '@/shared/api'

export const PRODUCTS_QUERY_KEY = queryKeys.productos.all

export interface ProductsQueryOptions {
  enabled?: boolean
}

export function productsListQuery(params: ProductListParams = {}) {
  return queryOptions({
    queryKey: queryKeys.productos.public.list(params),
    queryFn: () => getProducts<PublicProductSummary>(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function productDetailQuery(id: number) {
  return queryOptions({
    queryKey: queryKeys.productos.public.detail(id),
    queryFn: () => getProduct<PublicProductDetail>(id),
    enabled: Number.isInteger(id) && id > 0,
    staleTime: 30_000,
  })
}

export function managementProductsListQuery(params: ProductListParams = {}) {
  return queryOptions({
    queryKey: queryKeys.productos.management.list(params),
    queryFn: () => getManagementProducts(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function managementProductDetailQuery(id: number, incluirEliminados = false) {
  return queryOptions({
    queryKey: queryKeys.productos.management.detail(id, incluirEliminados),
    queryFn: () => getManagementProduct(id, { incluir_eliminados: incluirEliminados }),
    enabled: Number.isInteger(id) && id > 0,
    staleTime: 30_000,
  })
}

export function useProducts(params: ProductListParams = {}, options: ProductsQueryOptions = {}) {
  return useQuery({
    ...productsListQuery(params),
    enabled: options.enabled ?? true,
  })
}

export function useManagementProducts(
  params: ProductListParams = {},
  options: ProductsQueryOptions = {},
) {
  return useQuery({
    ...managementProductsListQuery(params),
    enabled: options.enabled ?? true,
  })
}

export function useProduct(id: number) {
  return useQuery(productDetailQuery(id))
}

export function useManagementProduct(id: number, incluirEliminados = false) {
  return useQuery(managementProductDetailQuery(id, incluirEliminados))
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
