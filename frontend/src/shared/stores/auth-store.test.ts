import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  LEGACY_AUTH_STORAGE_KEY,
  purgeLegacyAuthStorage,
  useAuthStore,
  useHasRole,
  useIsAuthenticated,
  type AuthTokens,
  type AuthUser,
} from '@/shared/stores/auth-store'

const tokens: AuthTokens = { accessToken: 'access-1' }

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT', 'PEDIDOS'],
}

const initialState = useAuthStore.getInitialState()

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
})

describe('authStore (in-memory)', () => {
  it('never writes tokens or user data to localStorage on login', () => {
    useAuthStore.getState().login(tokens, user)

    expect(useAuthStore.getState().accessToken).toBe(tokens.accessToken)
    expect(useAuthStore.getState().user).toEqual(user)
    expect(useAuthStore.getState().sessionGeneration).toBe(1)
    expect(localStorage.getItem(LEGACY_AUTH_STORAGE_KEY)).toBeNull()
    expect(localStorage.length).toBe(0)
  })

  it('purges legacy food-store-auth entries from localStorage', () => {
    localStorage.setItem(
      LEGACY_AUTH_STORAGE_KEY,
      JSON.stringify({ state: { accessToken: 'old', refreshToken: 'old', user }, version: 1 }),
    )

    purgeLegacyAuthStorage()

    expect(localStorage.getItem(LEGACY_AUTH_STORAGE_KEY)).toBeNull()
  })

  it('logout clears memory state, bumps sessionGeneration and purges legacy storage', () => {
    localStorage.setItem(LEGACY_AUTH_STORAGE_KEY, 'legacy')
    useAuthStore.getState().login(tokens, user)
    const beforeGen = useAuthStore.getState().sessionGeneration

    useAuthStore.getState().logout()

    const state = useAuthStore.getState()
    expect(state.accessToken).toBeNull()
    expect(state.user).toBeNull()
    expect(state.isHydrating).toBe(false)
    expect(state.isAuthenticated()).toBe(false)
    expect(state.sessionGeneration).toBe(beforeGen + 1)
    expect(localStorage.getItem(LEGACY_AUTH_STORAGE_KEY)).toBeNull()
  })

  it('hydrateSession restores token and user without bumping sessionGeneration', () => {
    useAuthStore.getState().setHydrating(true)
    const beforeGen = useAuthStore.getState().sessionGeneration

    useAuthStore.getState().hydrateSession(tokens, user)

    const state = useAuthStore.getState()
    expect(state.accessToken).toBe('access-1')
    expect(state.user).toEqual(user)
    expect(state.isHydrating).toBe(false)
    expect(state.sessionGeneration).toBe(beforeGen)
  })

  it('updateTokens replaces only the access token and keeps user and generation', () => {
    useAuthStore.getState().login(tokens, user)
    const gen = useAuthStore.getState().sessionGeneration

    useAuthStore.getState().updateTokens({ accessToken: 'access-2' })

    const state = useAuthStore.getState()
    expect(state.accessToken).toBe('access-2')
    expect(state.user).toEqual(user)
    expect(state.sessionGeneration).toBe(gen)
  })

  it('setUser replaces only the user and strips extra fields', () => {
    useAuthStore.getState().login(tokens, user)
    const updated = {
      ...user,
      nombre: 'Ada Lovelace',
      roles: ['ADMIN' as const],
      apellido: 'Extra',
      created_at: '2026-01-01',
    }

    useAuthStore.getState().setUser(updated)

    const state = useAuthStore.getState()
    expect(state.user).toEqual({
      id: 7,
      nombre: 'Ada Lovelace',
      email: 'ada@foodstore.test',
      roles: ['ADMIN'],
    })
    expect(state.accessToken).toBe('access-1')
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
