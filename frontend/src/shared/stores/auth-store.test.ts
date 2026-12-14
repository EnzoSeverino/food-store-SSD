import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AUTH_STORAGE_KEY,
  useAuthStore,
  useHasRole,
  useIsAuthenticated,
  type AuthTokens,
  type AuthUser,
} from '@/shared/stores/auth-store'

const tokens: AuthTokens = { accessToken: 'access-1', refreshToken: 'refresh-1' }

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT', 'PEDIDOS'],
}

const initialState = useAuthStore.getInitialState()

function persistedState(): string {
  return localStorage.getItem(AUTH_STORAGE_KEY) ?? ''
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
})

describe('authStore', () => {
  it('rehydrates the session from localStorage', async () => {
    localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ state: { ...tokens, user }, version: 1 }),
    )
    vi.resetModules()

    const { useAuthStore: rehydratedStore } = await import('@/shared/stores/auth-store')
    const state = rehydratedStore.getState()

    expect(state.accessToken).toBe(tokens.accessToken)
    expect(state.user).toEqual(user)
    expect(state.isAuthenticated()).toBe(true)
  })

  it('login stores tokens and user in the state and the storage', () => {
    useAuthStore.getState().login(tokens, user)

    expect(useAuthStore.getState().accessToken).toBe(tokens.accessToken)
    expect(useAuthStore.getState().user).toEqual(user)
    expect(persistedState()).toContain(tokens.accessToken)
    expect(persistedState()).toContain('ada@foodstore.test')
  })

  it('keeps the loading flag out of the persisted entry', () => {
    useAuthStore.setState({ isLoading: true })

    expect(persistedState()).not.toContain('isLoading')
  })

  it('logout empties the state and the persisted entry', () => {
    useAuthStore.getState().login(tokens, user)

    useAuthStore.getState().logout()

    const state = useAuthStore.getState()
    expect(state.accessToken).toBeNull()
    expect(state.refreshToken).toBeNull()
    expect(state.user).toBeNull()
    expect(state.isAuthenticated()).toBe(false)

    const stored = JSON.parse(persistedState()) as { state: Record<string, unknown> }
    expect(stored.state.accessToken).toBeNull()
    expect(stored.state.refreshToken).toBeNull()
    expect(stored.state.user).toBeNull()
  })

  it('updateTokens replaces the tokens and keeps the user', () => {
    useAuthStore.getState().login(tokens, user)

    useAuthStore.getState().updateTokens({ accessToken: 'access-2', refreshToken: 'refresh-2' })

    const state = useAuthStore.getState()
    expect(state.accessToken).toBe('access-2')
    expect(state.refreshToken).toBe('refresh-2')
    expect(state.user).toEqual(user)
  })

  it('setUser replaces only the user and keeps the tokens', () => {
    useAuthStore.getState().login(tokens, user)
    const updated: AuthUser = { ...user, nombre: 'Ada Lovelace', roles: ['ADMIN'] }

    useAuthStore.getState().setUser(updated)

    const state = useAuthStore.getState()
    expect(state.user).toEqual(updated)
    expect(state.accessToken).toBe('access-1')
    expect(state.refreshToken).toBe('refresh-1')
  })

  it('setUser persists the refreshed user and keeps the storage version', () => {
    useAuthStore.getState().login(tokens, user)
    const updated: AuthUser = { ...user, roles: ['CLIENT', 'ADMIN'] }

    useAuthStore.getState().setUser(updated)

    const stored = JSON.parse(persistedState()) as {
      state: Record<string, unknown>
      version: number
    }
    expect(stored.version).toBe(1)
    expect(stored.state.user).toEqual(updated)
    expect(stored.state.accessToken).toBe('access-1')
    expect(stored.state.refreshToken).toBe('refresh-1')
  })

  it('isAuthenticated requires both a token and a user', () => {
    expect(useAuthStore.getState().isAuthenticated()).toBe(false)

    useAuthStore.setState({ user })
    expect(useAuthStore.getState().isAuthenticated()).toBe(false)

    useAuthStore.setState({ accessToken: 'access-1' })
    expect(useAuthStore.getState().isAuthenticated()).toBe(true)
  })

  it('hasRole checks every role of the user', () => {
    useAuthStore.getState().login(tokens, user)

    expect(useAuthStore.getState().hasRole('PEDIDOS')).toBe(true)
    expect(useAuthStore.getState().hasRole('CLIENT')).toBe(true)
    expect(useAuthStore.getState().hasRole('ADMIN')).toBe(false)
  })

  it('hasRole is false without a session', () => {
    expect(useAuthStore.getState().hasRole('CLIENT')).toBe(false)
  })

  it('re-renders a component subscribed to hasRole when the roles change', () => {
    const { result } = renderHook(() => useHasRole('ADMIN'))

    expect(result.current).toBe(false)

    act(() => {
      useAuthStore.getState().login(tokens, { ...user, roles: ['CLIENT', 'ADMIN'] })
    })

    expect(result.current).toBe(true)
  })

  it('re-renders a component subscribed to isAuthenticated after login and logout', () => {
    const { result } = renderHook(() => useIsAuthenticated())

    expect(result.current).toBe(false)

    act(() => {
      useAuthStore.getState().login(tokens, user)
    })
    expect(result.current).toBe(true)

    act(() => {
      useAuthStore.getState().logout()
    })
    expect(result.current).toBe(false)
  })
})
