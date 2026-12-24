import type { Role } from '@/shared/stores/auth-store'

import { api } from './client'

export interface ProfileUserResponse {
  id: number
  nombre: string
  apellido: string
  email: string
  roles: Role[]
  created_at: string
}

export interface UpdateProfilePayload {
  nombre: string
  apellido: string
  email: string
  current_password?: string
}

export interface ChangePasswordPayload {
  current_password: string
  new_password: string
}

export async function getMyProfile(): Promise<ProfileUserResponse> {
  const { data } = await api.get<ProfileUserResponse>('/users/me')

  return data
}

export async function updateMyProfile(payload: UpdateProfilePayload): Promise<ProfileUserResponse> {
  const { data } = await api.patch<ProfileUserResponse>('/users/me', payload)

  return data
}

export async function changeMyPassword(payload: ChangePasswordPayload): Promise<void> {
  await api.post('/users/me/password', payload)
}
