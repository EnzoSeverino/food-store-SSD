import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type Role = 'ADMIN' | 'STOCK' | 'PEDIDOS' | 'CLIENT'

export interface AuthUser {
  id: number
  nombre: string
  email: string
  roles: Role[]
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
}

export interface AuthState {
  accessToken: string | null
  refreshToken: string | null
  user: AuthUser | null
  isLoading: boolean
  login: (tokens: AuthTokens, user: AuthUser) => void
  logout: () => void
  updateTokens: (tokens: AuthTokens) => void
  /** Refreshes the current user (name, roles) without touching the tokens. */
  setUser: (user: AuthUser) => void
  isAuthenticated: () => boolean
  hasRole: (role: Role) => boolean
}

export const AUTH_STORAGE_KEY = 'food-store-auth'

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isLoading: false,
      login: (tokens, user) => {
        set({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          user,
          isLoading: false,
        })
      },
      logout: () => {
        set({ accessToken: null, refreshToken: null, user: null, isLoading: false })
      },
      updateTokens: (tokens) => {
        set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken })
      },
      setUser: (user) => {
        set({ user })
      },
      isAuthenticated: () => {
        const { accessToken, user } = get()
        return Boolean(accessToken && user)
      },
      hasRole: (role) => {
        const roles = get().user?.roles

        return roles?.includes(role) ?? false
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
      }),
    },
  ),
)

export function useIsAuthenticated(): boolean {
  return useAuthStore((state) => Boolean(state.accessToken && state.user))
}

export function useHasRole(role: Role): boolean {
  return useAuthStore((state) => state.user?.roles.includes(role) ?? false)
}
