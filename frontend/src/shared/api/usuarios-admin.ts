import type { Role } from '@/shared/stores/auth-store'

import { api, type RequestOptions } from './client'

export interface AdminUser {
  id: number
  nombre: string
  apellido: string
  email: string
  roles: Role[]
  activo: boolean
  created_at: string
}

export interface AdminUserListParams {
  skip?: number
  limit?: number
  busqueda?: string
  rol?: Role
}

export interface AdminUserListResponse {
  items: AdminUser[]
  total: number
  skip: number
  limit: number
}

export interface UpdateAdminUserPayload {
  nombre: string
  apellido: string
  email: string
  roles: Role[]
}

function buildListParams(params: AdminUserListParams): Record<string, string | number> {
  const query: Record<string, string | number> = {}

  if (params.skip !== undefined) query.skip = params.skip
  if (params.limit !== undefined) query.limit = params.limit
  if (params.busqueda) query.busqueda = params.busqueda
  if (params.rol) query.rol = params.rol

  return query
}

export async function getAdminUsers(
  params: AdminUserListParams = {},
  options?: RequestOptions,
): Promise<AdminUserListResponse> {
  const { data } = await api.get<AdminUserListResponse>('/admin/usuarios', {
    params: buildListParams(params),
    ...(options?.signal ? { signal: options.signal } : {}),
  })

  return data
}

export async function updateAdminUser(
  id: number,
  payload: UpdateAdminUserPayload,
): Promise<AdminUser> {
  const { data } = await api.put<AdminUser>(`/admin/usuarios/${id}`, payload)

  return data
}

export async function setAdminUserStatus(id: number, activo: boolean): Promise<AdminUser> {
  const { data } = await api.patch<AdminUser>(`/admin/usuarios/${id}/estado`, { activo })

  return data
}
