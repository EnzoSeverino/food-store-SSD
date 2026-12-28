import { api, type RequestOptions } from './client'

export interface ProductCategoryLinkPayload {
  categoria_id: number
  es_principal: boolean
}

export interface ProductIngredientLinkPayload {
  ingrediente_id: number
  es_removible: boolean
}

export interface ProductCategory {
  id: number
  nombre: string
  es_principal: boolean
}

export interface ProductIngredient {
  id: number
  nombre: string
  es_alergeno: boolean
  es_removible: boolean
}

export interface PublicProductSummary {
  id: number
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  disponible: boolean
  hay_stock: boolean
}

export interface PublicProductDetail extends PublicProductSummary {
  categorias: ProductCategory[]
  ingredientes: ProductIngredient[]
}

export interface CatalogAllergen {
  id: number
  nombre: string
}

export interface ManagementProductSummary {
  id: number
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  disponible: boolean
  stock_cantidad: number
  hay_stock: boolean
  deleted_at: string | null
}

export interface ManagementProductDetail extends ManagementProductSummary {
  categorias: ProductCategory[]
  ingredientes: ProductIngredient[]
}

export interface ProductListResponse<T> {
  items: T[]
  total: number
  skip: number
  limit: number
}

export type PublicProductListResponse = ProductListResponse<PublicProductSummary>
export type ManagementProductListResponse = ProductListResponse<ManagementProductSummary>

export interface ProductListParams {
  skip?: number
  limit?: number
  categoria?: number
  busqueda?: string
  precio_min?: number
  precio_max?: number
  disponible?: boolean
  incluir_eliminados?: boolean
  excluir_alergenos?: string
}

export interface ProductCreatePayload {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  stock_cantidad?: number
  disponible?: boolean
  categorias?: ProductCategoryLinkPayload[]
  ingredientes?: ProductIngredientLinkPayload[]
}

export interface ProductUpdatePayload {
  nombre: string
  descripcion: string
  imagen_url: string
  precio_base: number
  disponible?: boolean | null
  categorias?: ProductCategoryLinkPayload[]
  ingredientes?: ProductIngredientLinkPayload[]
}

export interface ProductCategoriesReplacePayload {
  categorias: ProductCategoryLinkPayload[]
}

export interface ProductIngredientsReplacePayload {
  ingredientes: ProductIngredientLinkPayload[]
}

export interface ProductAvailabilityPayload {
  disponible: boolean
}

export type StockOperacion = 'incremento' | 'absoluto'

export interface ProductStockPayload {
  cantidad: number
  operacion?: StockOperacion
}

export async function getProducts<T = PublicProductSummary>(
  params?: ProductListParams,
  options?: RequestOptions,
): Promise<ProductListResponse<T>> {
  const { data } = await api.get<ProductListResponse<T>>('/productos', {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function getProduct<T = PublicProductDetail>(
  id: number,
  params?: { incluir_eliminados?: boolean },
  options?: RequestOptions,
): Promise<T> {
  const { data } = await api.get<T>(`/productos/${id}`, {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function getManagementProducts(
  params?: ProductListParams,
  options?: RequestOptions,
): Promise<ManagementProductListResponse> {
  const { data } = await api.get<ManagementProductListResponse>('/gestion/productos', {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function getManagementProduct(
  id: number,
  params?: { incluir_eliminados?: boolean },
  options?: RequestOptions,
): Promise<ManagementProductDetail> {
  const { data } = await api.get<ManagementProductDetail>(`/gestion/productos/${id}`, {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function getCatalogAllergens(options?: RequestOptions): Promise<CatalogAllergen[]> {
  const { data } = options?.signal
    ? await api.get<CatalogAllergen[]>('/productos/alergenos', { signal: options.signal })
    : await api.get<CatalogAllergen[]>('/productos/alergenos')
  return data
}

export async function createProduct(
  payload: ProductCreatePayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.post<ManagementProductDetail>('/productos', payload)
  return data
}

export async function updateProduct(
  id: number,
  payload: ProductUpdatePayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.put<ManagementProductDetail>(`/productos/${id}`, payload)
  return data
}

export async function deleteProduct(id: number): Promise<void> {
  await api.delete(`/productos/${id}`)
}

export async function replaceProductCategories(
  id: number,
  payload: ProductCategoriesReplacePayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.put<ManagementProductDetail>(`/productos/${id}/categorias`, payload)
  return data
}

export async function replaceProductIngredients(
  id: number,
  payload: ProductIngredientsReplacePayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.put<ManagementProductDetail>(`/productos/${id}/ingredientes`, payload)
  return data
}

export async function updateProductAvailability(
  id: number,
  payload: ProductAvailabilityPayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.patch<ManagementProductDetail>(
    `/productos/${id}/disponibilidad`,
    payload,
  )
  return data
}

export async function updateProductStock(
  id: number,
  payload: ProductStockPayload,
): Promise<ManagementProductDetail> {
  const { data } = await api.patch<ManagementProductDetail>(`/productos/${id}/stock`, payload)
  return data
}
