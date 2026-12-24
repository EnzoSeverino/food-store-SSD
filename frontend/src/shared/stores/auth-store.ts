import { create } from 'zustand'

export type Role = 'ADMIN' | 'STOCK' | 'PEDIDOS' | 'CLIENT'

export interface AuthUser {
  id: number
  nombre: string
  email: string
  roles: Role[]
}

export interface AuthTokens {
  accessToken: string
}

export interface AuthState {
  accessToken: string | null
  user: AuthUser | null
  isLoading: boolean
  /** True while SessionBootstrap performs silent cookie hydration on app startup. */
  isHydrating: boolean
  /** Monotonic counter bumped on login/logout to invalidate in-flight renewals. */
  sessionGeneration: number
  login: (tokens: AuthTokens, user: AuthUser) => void
  /** Restores the session during startup hydration without bumping sessionGeneration. */
  hydrateSession: (tokens: AuthTokens, user: AuthUser) => void
  logout: () => void
  updateTokens: (tokens: AuthTokens) => void
  /** Refreshes the current user (name, roles) without touching the access token. */
  setUser: (user: AuthUser) => void
  setHydrating: (isHydrating: boolean) => void
  isAuthenticated: () => boolean
  hasRole: (role: Role) => boolean
}

export const LEGACY_AUTH_STORAGE_KEY = 'food-store-auth'

export function purgeLegacyAuthStorage(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LEGACY_AUTH_STORAGE_KEY)
    }
  } catch {
    // Ignore storage access errors (private browsing, restricted environments).
  }
}

export function toAuthUser(user: Pick<AuthUser, 'id' | 'nombre' | 'email' | 'roles'>): AuthUser {
  return {
    id: user.id,
    nombre: user.nombre,
    email: user.email,
    roles: [...user.roles],
  }
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  accessToken: null,
  user: null,
  isLoading: false,
  isHydrating: false,
  sessionGeneration: 0,
  login: (tokens, user) => {
    set({
      accessToken: tokens.accessToken,
      user: toAuthUser(user),
      isLoading: false,
      isHydrating: false,
      sessionGeneration: get().sessionGeneration + 1,
    })
  },
  hydrateSession: (tokens, user) => {
    set({
      accessToken: tokens.accessToken,
      user: toAuthUser(user),
      isLoading: false,
      isHydrating: false,
    })
  },
  logout: () => {
    purgeLegacyAuthStorage()
    set({
      accessToken: null,
      user: null,
      isLoading: false,
      isHydrating: false,
      sessionGeneration: get().sessionGeneration + 1,
    })
  },
  updateTokens: (tokens) => {
    set({ accessToken: tokens.accessToken })
  },
  setUser: (user) => {
    set({ user: toAuthUser(user) })
  },
  setHydrating: (isHydrating) => {
    set({ isHydrating })
  },
  isAuthenticated: () => {
    const { accessToken, user } = get()
    return Boolean(accessToken && user)
  },
  hasRole: (role) => {
    const roles = get().user?.roles

    return roles?.includes(role) ?? false
  },
}))

export function useIsAuthenticated(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken && state.user))
}

export function useHasRole(role: Role): boolean {
  return useAuthStore((state) => state.user?.roles.includes(role) ?? false)
}
