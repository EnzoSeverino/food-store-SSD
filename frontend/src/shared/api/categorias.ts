import { api, type RequestOptions } from './client'

export interface CategoryTreeNode {
  id: number
  nombre: string
  padre_id: number | null
  subcategories: CategoryTreeNode[]
}

export interface CategoryResponse {
  id: number
  nombre: string
  padre_id: number | null
}

export interface CategoryPayload {
  nombre: string
  padre_id: number | null
}

export async function getCategories(options?: RequestOptions): Promise<CategoryTreeNode[]> {
  const { data } = options?.signal
    ? await api.get<CategoryTreeNode[]>('/categorias', { signal: options.signal })
    : await api.get<CategoryTreeNode[]>('/categorias')
  return data
}

export async function createCategory(payload: CategoryPayload): Promise<CategoryResponse> {
  const { data } = await api.post<CategoryResponse>('/categorias', payload)
  return data
}

export async function updateCategory(
  id: number,
  payload: CategoryPayload,
): Promise<CategoryResponse> {
  const { data } = await api.put<CategoryResponse>(`/categorias/${id}`, payload)
  return data
}

export async function deleteCategory(id: number): Promise<void> {
  await api.delete(`/categorias/${id}`)
}
