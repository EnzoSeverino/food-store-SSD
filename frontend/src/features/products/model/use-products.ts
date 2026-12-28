import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  createProduct,
  deleteProduct,
  getManagementProduct,
  getManagementProducts,
  getProduct,
  getProducts,
  queryKeys,
  updateProduct,
  updateProductAvailability,
  updateProductStock,
  type ProductCreatePayload,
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
    queryFn: ({ signal }) => getProducts<PublicProductSummary>(params, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function productDetailQuery(id: number | null) {
  const isValidId = id !== null && Number.isInteger(id) && id > 0

  return queryOptions({
    queryKey: queryKeys.productos.public.detail(id ?? 0),
    queryFn: isValidId
      ? ({ signal }) => getProduct<PublicProductDetail>(id, undefined, { signal })
      : skipToken,
    staleTime: 30_000,
  })
}

export function managementProductsListQuery(params: ProductListParams = {}) {
  return queryOptions({
    queryKey: queryKeys.productos.management.list(params),
    queryFn: ({ signal }) => getManagementProducts(params, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function managementProductDetailQuery(id: number | null, incluirEliminados = false) {
  const isValidId = id !== null && Number.isInteger(id) && id > 0

  return queryOptions({
    queryKey: queryKeys.productos.management.detail(id ?? 0, incluirEliminados),
    queryFn: isValidId
      ? ({ signal }) =>
          getManagementProduct(id, { incluir_eliminados: incluirEliminados }, { signal })
      : skipToken,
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

export function useProduct(id: number | null) {
  return useQuery(productDetailQuery(id))
}

export function useManagementProduct(id: number | null, incluirEliminados = false) {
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
    mutationFn: ({ id, payload }: { id: number; payload: ProductUpdatePayload }) =>
      updateProduct(id, payload),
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
