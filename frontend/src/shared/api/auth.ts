import type { Role } from '@/shared/stores/auth-store'

import { api } from './client'

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
}

export interface AuthUserResponse {
  id: number
  nombre: string
  apellido: string
  email: string
  roles: Role[]
  created_at: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterPayload {
  nombre: string
  apellido: string
  email: string
  password: string
}

export interface RefreshPayload {
  refresh_token: string
}

export interface LogoutPayload {
  refresh_token: string
}

/**
 * Session endpoints opt out of the 401 refresh flow: a rejected login must not
 * renew, a rejected refresh must not renew itself, and logout must always clear
 * the local session.
 */
export const SESSION_REQUEST_CONFIG = { skipAuthRefresh: true } as const

export async function login(payload: LoginPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/login', payload, SESSION_REQUEST_CONFIG)

  return data
}

export async function register(payload: RegisterPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>(
    '/auth/register',
    payload,
    SESSION_REQUEST_CONFIG,
  )

  return data
}

export async function refresh(payload: RefreshPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/refresh', payload, SESSION_REQUEST_CONFIG)

  return data
}

export async function logout(payload: LogoutPayload): Promise<void> {
  await api.post('/auth/logout', payload, SESSION_REQUEST_CONFIG)
}

export async function me(): Promise<AuthUserResponse> {
  const { data } = await api.get<AuthUserResponse>('/auth/me')

  return data
}
