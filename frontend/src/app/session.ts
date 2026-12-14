import {
  refresh as refreshSession,
  setErrorHandler,
  setUnauthorizedHandler,
  toastError,
  type RefreshPayload,
  type TokenResponse,
  type UnauthorizedHandler,
} from '@/shared/api'
import { createSessionRefreshHandler } from '@/shared/api/session-refresh'
import { useAuthStore } from '@/shared/stores/auth-store'

export interface SessionHandlerOptions {
  /** Injectable for tests; defaults to the real `/auth/refresh` call. */
  refresh?: (payload: RefreshPayload) => Promise<TokenResponse>
  /** Runs after the local session is cleared. Defaults to a hard redirect. */
  onSessionExpired?: () => void
}

function redirectToLogin(): void {
  window.location.assign('/login')
}

/**
 * Wires the refresh coordinator into the HTTP client singleton. Called from
 * bootstrap before mounting the router so the order of component mounting does
 * not matter: any request made by the app already has the handler installed.
 */
export function installSessionHandlers(options: SessionHandlerOptions = {}): UnauthorizedHandler {
  const refresh = options.refresh ?? refreshSession
  const onSessionExpired = options.onSessionExpired ?? redirectToLogin

  const handler = createSessionRefreshHandler({
    refresh,
    getSession: () => {
      const state = useAuthStore.getState()

      return { accessToken: state.accessToken, refreshToken: state.refreshToken }
    },
    updateTokens: (tokens) => useAuthStore.getState().updateTokens(tokens),
    expire: () => {
      useAuthStore.getState().logout()
      onSessionExpired()
    },
  })

  setUnauthorizedHandler(handler)
  setErrorHandler(toastError)

  return handler
}
