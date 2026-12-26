import { api, type RequestOptions } from './client'

export interface Ingredient {
  id: number
  nombre: string
  es_alergeno: boolean
}

export interface IngredientListResponse {
  items: Ingredient[]
  total: number
  skip: number
  limit: number
}

export interface IngredientPayload {
  nombre: string
  es_alergeno: boolean
}

export async function getIngredients(
  params?: {
    skip?: number
    limit?: number
    es_alergeno?: boolean
  },
  options?: RequestOptions,
): Promise<IngredientListResponse> {
  const { data } = await api.get<IngredientListResponse>('/ingredientes', {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function createIngredient(payload: IngredientPayload): Promise<Ingredient> {
  const { data } = await api.post<Ingredient>('/ingredientes', payload)
  return data
}

export async function updateIngredient(
  id: number,
  payload: IngredientPayload,
): Promise<Ingredient> {
  const { data } = await api.put<Ingredient>(`/ingredientes/${id}`, payload)
  return data
}

export async function deleteIngredient(id: number): Promise<void> {
  await api.delete(`/ingredientes/${id}`)
}
