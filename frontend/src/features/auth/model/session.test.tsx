import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY } from '@/shared/lib/session-cleanup'
import { useAuthStore } from '@/shared/stores/auth-store'
import { useUiStore } from '@/shared/stores/ui-store'

import { useLogin } from './use-login'
import { useLogout } from './use-logout'
import { useRegister } from './use-register'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    login: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
  }
})

import { login, logout, me, register } from '@/shared/api'

const mockedLogin = vi.mocked(login)
const mockedRegister = vi.mocked(register)
const mockedMe = vi.mocked(me)
const mockedLogout = vi.mocked(logout)

const tokens = {
  access_token: 'access-1',
  token_type: 'bearer',
  expires_in: 1800,
}

const apiUser = {
  id: 7,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT' as const],
  created_at: '2026-12-12T00:00:00Z',
}

const expectedAuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@example.com',
  roles: ['CLIENT' as const],
}

const initialState = useAuthStore.getInitialState()

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  useAuthStore.setState(initialState, true)
  useUiStore.setState(useUiStore.getInitialState(), true)
  vi.clearAllMocks()
})

describe('useLogin', () => {
  it('hydrates the store with accessToken and normalized user from /auth/me', async () => {
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockImplementation(async () => {
      // The access token must already be available for /auth/me.
      expect(useAuthStore.getState().accessToken).toBe('access-1')
      return apiUser
    })

    const { result } = renderHook(() => useLogin(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ email: 'ada@example.com', password: 'Secret123' })
    })

    const state = useAuthStore.getState()
    expect(state.accessToken).toBe('access-1')
    expect(state.user).toEqual(expectedAuthUser)
    expect(state.isAuthenticated()).toBe(true)
  })

  it('clears the session when /auth/me fails', async () => {
    const error = new ApiError({
      status: 500,
      type: 'urn:foodstore:error:internal',
      title: 'Internal Server Error',
    })
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockRejectedValue(error)

    const { result } = renderHook(() => useLogin(), { wrapper })

    await act(async () => {
      await expect(
        result.current.mutateAsync({ email: 'ada@example.com', password: 'Secret123' }),
      ).rejects.toBe(error)
    })

    await waitFor(() => {
      const state = useAuthStore.getState()
      expect(state.accessToken).toBeNull()
      expect(state.user).toBeNull()
    })
  })
})

describe('useRegister', () => {
  it('hydrates the session right after registration', async () => {
    mockedRegister.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(apiUser)

    const { result } = renderHook(() => useRegister(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        nombre: 'Ada',
        apellido: 'Lovelace',
        email: 'ada@example.com',
        password: 'Secret123',
      })
    })

    const state = useAuthStore.getState()
    expect(state.accessToken).toBe('access-1')
    expect(state.user).toEqual(expectedAuthUser)
    expect(state.isAuthenticated()).toBe(true)
  })
})

describe('useLogout', () => {
  function startSession() {
    useAuthStore.getState().login({ accessToken: 'access-1' }, expectedAuthUser)
  }

  function hookWithCache() {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
    })

    function cacheWrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    }

    return { queryClient, ...renderHook(() => useLogout(), { wrapper: cacheWrapper }) }
  }

  it('calls /auth/logout without body and clears store, confirmation storage and drawers', async () => {
    startSession()
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 12, userId: 7 }),
    )
    useUiStore.getState().openCartDrawer()
    useUiStore.getState().setSidebarOpen(true)
    mockedLogout.mockResolvedValue(undefined)

    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(mockedLogout).toHaveBeenCalledWith()
    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(useUiStore.getState().sidebarOpen).toBe(false)
  })

  it('empties a populated query cache', async () => {
    startSession()
    mockedLogout.mockResolvedValue(undefined)
    const { result, queryClient } = hookWithCache()
    queryClient.setQueryData(['pedidos'], [{ id: 1 }])
    queryClient.setQueryData(['perfil'], { id: 7 })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(queryClient.getQueryData(['pedidos'])).toBeUndefined()
    expect(queryClient.getQueryData(['perfil'])).toBeUndefined()
  })

  it('clears the store even when the revocation request fails', async () => {
    startSession()
    mockedLogout.mockRejectedValue(
      new ApiError({ status: 0, type: 'urn:foodstore:error:network', title: 'Network' }),
    )

    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeInstanceOf(ApiError)
    })

    await waitFor(() => {
      expect(useAuthStore.getState().user).toBeNull()
      expect(useAuthStore.getState().accessToken).toBeNull()
    })
  })
})

describe('query cache reset on session change', () => {
  function hookWithCache<T>(hook: () => T) {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
    })

    function cacheWrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    }

    return { queryClient, ...renderHook(hook, { wrapper: cacheWrapper }) }
  }

  it('does not let a new login inherit data or confirmation storage from the previous session', async () => {
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(apiUser)
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 99, userId: 1 }),
    )
    const { result, queryClient } = hookWithCache(() => useLogin())
    queryClient.setQueryData(['perfil'], { id: 1, nombre: 'Anterior' })

    await act(async () => {
      await result.current.mutateAsync({ email: 'ada@example.com', password: 'Secret123' })
    })

    expect(queryClient.getQueryData(['perfil'])).toBeUndefined()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    expect(useAuthStore.getState().user).toEqual(expectedAuthUser)
  })

  it('empties the cache after a successful registration', async () => {
    mockedRegister.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(apiUser)
    const { result, queryClient } = hookWithCache(() => useRegister())
    queryClient.setQueryData(['catalogo'], [{ id: 1 }])

    await act(async () => {
      await result.current.mutateAsync({
        nombre: 'Ada',
        apellido: 'Lovelace',
        email: 'ada@example.com',
        password: 'Secret123',
      })
    })

    expect(queryClient.getQueryData(['catalogo'])).toBeUndefined()
  })
})
