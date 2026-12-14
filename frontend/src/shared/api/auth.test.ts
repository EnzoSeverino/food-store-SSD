import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/problems'
import {
  SESSION_REQUEST_CONFIG,
  login,
  logout,
  me,
  refresh,
  register,
} from '@/shared/api/auth'

vi.mock('@/shared/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const tokenResponse = {
  access_token: 'access',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 1800,
}

const userResponse = {
  id: 1,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT' as const],
  created_at: '2026-12-12T00:00:00Z',
}

const post = vi.mocked(api.post)
const get = vi.mocked(api.get)

beforeEach(() => {
  post.mockReset()
  get.mockReset()
})

describe('auth api', () => {
  it('posts credentials to /auth/login without the refresh flow', async () => {
    post.mockResolvedValue({ data: tokenResponse })

    await expect(login({ email: 'ada@example.com', password: 'Secret123' })).resolves.toEqual(
      tokenResponse,
    )
    expect(post).toHaveBeenCalledWith(
      '/auth/login',
      { email: 'ada@example.com', password: 'Secret123' },
      SESSION_REQUEST_CONFIG,
    )
  })

  it('posts the registration payload to /auth/register without the refresh flow', async () => {
    post.mockResolvedValue({ data: tokenResponse })
    const payload = {
      nombre: 'Ada',
      apellido: 'Lovelace',
      email: 'ada@example.com',
      password: 'Secret123',
    }

    await expect(register(payload)).resolves.toEqual(tokenResponse)
    expect(post).toHaveBeenCalledWith('/auth/register', payload, SESSION_REQUEST_CONFIG)
  })

  it('posts the refresh token to /auth/refresh without the refresh flow', async () => {
    post.mockResolvedValue({ data: tokenResponse })

    await expect(refresh({ refresh_token: 'refresh' })).resolves.toEqual(tokenResponse)
    expect(post).toHaveBeenCalledWith(
      '/auth/refresh',
      { refresh_token: 'refresh' },
      SESSION_REQUEST_CONFIG,
    )
  })

  it('posts the refresh token to /auth/logout without the refresh flow', async () => {
    post.mockResolvedValue({ data: undefined })

    await expect(logout({ refresh_token: 'refresh' })).resolves.toBeUndefined()
    expect(post).toHaveBeenCalledWith(
      '/auth/logout',
      { refresh_token: 'refresh' },
      SESSION_REQUEST_CONFIG,
    )
  })

  it('gets the current user from /auth/me', async () => {
    get.mockResolvedValue({ data: userResponse })

    await expect(me()).resolves.toEqual(userResponse)
    expect(get).toHaveBeenCalledWith('/auth/me')
  })

  it('propagates ApiError from the client', async () => {
    const error = new ApiError({
      status: 401,
      type: 'urn:foodstore:error:unauthorized',
      title: 'Unauthorized',
      detail: 'Invalid email or password',
    })
    post.mockRejectedValue(error)

    await expect(login({ email: 'ada@example.com', password: 'Wrong123' })).rejects.toBe(error)
  })
})
