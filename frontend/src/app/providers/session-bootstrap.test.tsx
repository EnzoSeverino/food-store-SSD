import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SessionBootstrap } from '@/app/providers/session-bootstrap'
import { ApiError } from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return { ...actual, me: vi.fn() }
})

import { me } from '@/shared/api'

const mockedMe = vi.mocked(me)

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
  useAuthStore.getState().login(
    { accessToken: 'access-1', refreshToken: 'refresh-1' },
    persistedUser,
  )
}

beforeEach(() => {
  resetStores()
  vi.clearAllMocks()
})

describe('SessionBootstrap', () => {
  it('refreshes the user and roles from /auth/me', async () => {
    mockedMe.mockResolvedValue(refreshedUser)
    startSession()

    render(<SessionBootstrap />)

    await waitFor(() => {
      expect(useAuthStore.getState().user).toEqual({
        id: 7,
        nombre: 'Ada Lovelace',
        email: 'ada@foodstore.test',
        roles: ['CLIENT', 'ADMIN'],
      })
    })
    expect(mockedMe).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().refreshToken).toBe('refresh-1')
  })

  it('does not request /auth/me without a persisted session', () => {
    render(<SessionBootstrap />)

    expect(mockedMe).not.toHaveBeenCalled()
  })

  it('keeps the persisted session on a network failure', async () => {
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

  it('leaves a 401 to the refresh coordinator instead of logging out', async () => {
    mockedMe.mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:foodstore:error:unauthorized',
        title: 'No autorizado',
      }),
    )
    startSession()

    render(<SessionBootstrap />)

    await waitFor(() => expect(mockedMe).toHaveBeenCalledTimes(1))
    expect(useAuthStore.getState().accessToken).toBe('access-1')
    expect(useAuthStore.getState().user).toEqual(persistedUser)
  })

  it('requests /auth/me only once per mount', async () => {
    mockedMe.mockResolvedValue(refreshedUser)
    startSession()

    const { rerender } = render(<SessionBootstrap />)
    rerender(<SessionBootstrap />)

    await waitFor(() => expect(useAuthStore.getState().user?.roles).toContain('ADMIN'))
    expect(mockedMe).toHaveBeenCalledTimes(1)
  })
})
