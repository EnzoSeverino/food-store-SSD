import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getAdminUsers,
  me,
  setAdminUserStatus,
  updateAdminUser,
  type AdminUser,
} from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import {
  ADMIN_USERS_QUERY_KEY,
  adminUsersQueryKey,
  useAdminUsers,
  useSetAdminUserStatus,
  useUpdateAdminUser,
} from './use-admin-users'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getAdminUsers: vi.fn(),
    updateAdminUser: vi.fn(),
    setAdminUserStatus: vi.fn(),
    me: vi.fn(),
  }
})

const mockedGetAdminUsers = vi.mocked(getAdminUsers)
const mockedUpdateAdminUser = vi.mocked(updateAdminUser)
const mockedSetAdminUserStatus = vi.mocked(setAdminUserStatus)
const mockedMe = vi.mocked(me)
const initialState = useAuthStore.getInitialState()

const targetUser: AdminUser = {
  id: 8,
  nombre: 'Grace',
  apellido: 'Hopper',
  email: 'grace@example.com',
  roles: ['CLIENT'],
  activo: true,
  created_at: '2026-12-21T12:00:00Z',
}

function signInAs(id: number, roles: AdminUser['roles'] = ['ADMIN']) {
  useAuthStore.setState({
    accessToken: 'access-token',
    user: { id, nombre: 'Ada', email: 'ada@example.com', roles },
  })
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  return { queryClient, invalidateSpy, Wrapper }
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  vi.clearAllMocks()
})

describe('admin users query keys', () => {
  it('builds a list query key under the admin usuarios prefix', () => {
    const params = { skip: 0, limit: 10, busqueda: 'ada' }

    expect(adminUsersQueryKey(params)).toEqual(['admin', 'usuarios', 'list', params])
    expect(ADMIN_USERS_QUERY_KEY).toEqual(['admin', 'usuarios'])
  })
})

describe('useAdminUsers', () => {
  it('fetches the admin users list with the given params', async () => {
    const response = { items: [targetUser], total: 1, skip: 0, limit: 10 }
    mockedGetAdminUsers.mockResolvedValue(response)
    const { Wrapper } = setup()

    const { result } = renderHook(() => useAdminUsers({ skip: 0, limit: 10 }), {
      wrapper: Wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetAdminUsers).toHaveBeenCalledWith(
      { skip: 0, limit: 10 },
      { signal: expect.any(AbortSignal) },
    )
    expect(result.current.data).toEqual(response)
  })
})

describe('useUpdateAdminUser', () => {
  it('updates a user, refreshes the current session when it is the edited user and invalidates the list', async () => {
    signInAs(8, ['CLIENT'])
    const updated = { ...targetUser, nombre: 'Updated', roles: ['ADMIN' as const] }
    mockedUpdateAdminUser.mockResolvedValue(updated)
    mockedMe.mockResolvedValue({
      id: 8,
      nombre: 'Updated',
      apellido: 'Hopper',
      email: 'grace@example.com',
      roles: ['ADMIN'],
      created_at: targetUser.created_at,
    })
    const { invalidateSpy, Wrapper } = setup()
    const { result } = renderHook(() => useUpdateAdminUser(), { wrapper: Wrapper })
    const payload = {
      nombre: 'Updated',
      apellido: 'Hopper',
      email: 'grace@example.com',
      roles: ['ADMIN' as const],
    }

    await act(async () => {
      await result.current.mutateAsync({ id: 8, payload })
    })

    expect(mockedUpdateAdminUser).toHaveBeenCalledWith(8, payload)
    await waitFor(() => expect(mockedMe).toHaveBeenCalled())
    expect(useAuthStore.getState().user?.roles).toEqual(['ADMIN'])
    expect(useAuthStore.getState().user?.nombre).toBe('Updated')
    expect(useAuthStore.getState().user).toEqual({
      id: 8,
      nombre: 'Updated',
      email: 'grace@example.com',
      roles: ['ADMIN'],
    })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ADMIN_USERS_QUERY_KEY })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['users', 'me'] })
  })

  it('does not refresh the session when another user is edited', async () => {
    signInAs(7, ['ADMIN'])
    mockedUpdateAdminUser.mockResolvedValue({ ...targetUser, nombre: 'Other' })
    const { invalidateSpy, Wrapper } = setup()
    const { result } = renderHook(() => useUpdateAdminUser(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        id: 8,
        payload: {
          nombre: 'Other',
          apellido: 'Hopper',
          email: 'grace@example.com',
          roles: ['CLIENT'],
        },
      })
    })

    expect(mockedMe).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user?.nombre).toBe('Ada')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ADMIN_USERS_QUERY_KEY })
  })
})

describe('useSetAdminUserStatus', () => {
  it('changes the status, refreshes a self session and invalidates the list', async () => {
    signInAs(8, ['ADMIN'])
    const updated = { ...targetUser, activo: false }
    mockedSetAdminUserStatus.mockResolvedValue(updated)
    mockedMe.mockResolvedValue({
      id: 8,
      nombre: 'Grace',
      apellido: 'Hopper',
      email: 'grace@example.com',
      roles: ['ADMIN'],
      created_at: targetUser.created_at,
    })
    const { invalidateSpy, Wrapper } = setup()
    const { result } = renderHook(() => useSetAdminUserStatus(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ id: 8, activo: false })
    })

    expect(mockedSetAdminUserStatus).toHaveBeenCalledWith(8, false)
    expect(mockedMe).toHaveBeenCalled()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ADMIN_USERS_QUERY_KEY })
  })
})
