import type { Role } from '@/shared/stores/auth-store'

import { api, type RetryableConfig } from './client'

export interface TokenResponse {
  access_token: string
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

export interface GoogleLoginPayload {
  credential: string
}

/**
 * Session endpoints opt out of the 401 refresh flow and global error toast:
 * bad credentials belong to the form, a rejected refresh must not renew itself,
 * and logout must always clear the local session.
 */
export const SESSION_REQUEST_CONFIG = {
  skipAuthRefresh: true,
  skipErrorToast: true,
} as const

export async function login(payload: LoginPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/login', payload, SESSION_REQUEST_CONFIG)

  return data
}

export async function loginWithGoogle(payload: GoogleLoginPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/google', payload, SESSION_REQUEST_CONFIG)

  return data
}

export async function register(payload: RegisterPayload): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/register', payload, SESSION_REQUEST_CONFIG)

  return data
}

export async function refresh(config?: Partial<RetryableConfig>): Promise<TokenResponse> {
  const { data } = await api.post<TokenResponse>('/auth/refresh', undefined, {
    ...SESSION_REQUEST_CONFIG,
    ...config,
  })

  return data
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout', undefined, SESSION_REQUEST_CONFIG)
}

export async function me(config?: Partial<RetryableConfig>): Promise<AuthUserResponse> {
  const { data } = await api.get<AuthUserResponse>('/auth/me', config)

  return data
}
