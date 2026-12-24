import { StrictMode } from 'react'
import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SessionBootstrap } from '@/app/providers/session-bootstrap'
import { ApiError } from '@/shared/api'
import { LEGACY_AUTH_STORAGE_KEY, useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return { ...actual, me: vi.fn(), refresh: vi.fn() }
})

import { me, refresh } from '@/shared/api'

const mockedMe = vi.mocked(me)
const mockedRefresh = vi.mocked(refresh)

const persistedUser: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

const refreshedUser = {
  id: 7,
  nombre: 'Ada Lovelace',
  apellido: 'Lovelace',
  email: 'ada@foodstore.test',
  roles: ['CLIENT' as const, 'ADMIN' as const],
  created_at: '2026-12-12T00:00:00Z',
}

function startSession() {
  useAuthStore.getState().login({ accessToken: 'access-1' }, persistedUser)
}

beforeEach(() => {
  resetStores()
  vi.clearAllMocks()
})

describe('SessionBootstrap', () => {
  it('rehydrates session silently via cookie refresh and /auth/me under StrictMode', async () => {
    localStorage.setItem(LEGACY_AUTH_STORAGE_KEY, 'legacy-value')
    mockedRefresh.mockResolvedValue({
      access_token: 'access-cookie',
      token_type: 'bearer',
      expires_in: 1800,
    })
    mockedMe.mockResolvedValue(refreshedUser)

    render(
      <StrictMode>
        <SessionBootstrap />
      </StrictMode>,
    )

    await waitFor(() => {
      expect(useAuthStore.getState().user).toEqual({
        id: 7,
        nombre: 'Ada Lovelace',
        email: 'ada@foodstore.test',
        roles: ['CLIENT', 'ADMIN'],
      })
    })
    expect(useAuthStore.getState().accessToken).toBe('access-cookie')
    expect(useAuthStore.getState().isHydrating).toBe(false)
    expect(mockedRefresh).toHaveBeenCalledTimes(1)
    expect(mockedMe).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(LEGACY_AUTH_STORAGE_KEY)).toBeNull()
  })

  it('refreshes user and roles from /auth/me under StrictMode when accessToken is in memory', async () => {
    mockedMe.mockResolvedValue(refreshedUser)
    startSession()

    render(
      <StrictMode>
        <SessionBootstrap />
      </StrictMode>,
    )

    await waitFor(() => {
      expect(useAuthStore.getState().user).toEqual({
        id: 7,
        nombre: 'Ada Lovelace',
        email: 'ada@foodstore.test',
        roles: ['CLIENT', 'ADMIN'],
      })
    })
    expect(mockedRefresh).not.toHaveBeenCalled()
    expect(mockedMe).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBe('access-1')
  })

  it('ends hydration cleanly when silent cookie refresh fails', async () => {
    mockedRefresh.mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:foodstore:error:unauthorized',
        title: 'No autorizado',
      }),
    )

    render(<SessionBootstrap />)

    await waitFor(() => expect(mockedRefresh).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(useAuthStore.getState().isHydrating).toBe(false))
    expect(mockedMe).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('does not resurrect user data if logout happens while /auth/me is in flight', async () => {
    let resolveMe!: (value: typeof refreshedUser) => void
    mockedMe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve
        }),
    )
    startSession()

    render(<SessionBootstrap />)
    await waitFor(() => expect(mockedMe).toHaveBeenCalledTimes(1))

    useAuthStore.getState().logout()
    resolveMe(refreshedUser)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('keeps the in-memory session on a network failure', async () => {
    mockedMe.mockRejectedValue(
      new ApiError({
        status: 0,
        type: 'urn:foodstore:error:network',
        title: 'No se pudo conectar con el servidor',
      }),
    )
    startSession()

    render(<SessionBootstrap />)

    await waitFor(() => expect(mockedMe).toHaveBeenCalledTimes(1))
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().user).toEqual(persistedUser)
  })
})
