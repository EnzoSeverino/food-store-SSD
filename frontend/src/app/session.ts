import type { QueryClient } from '@tanstack/react-query'

import { queryClient as defaultQueryClient } from '@/app/providers/query-client'
import {
  refresh as refreshSession,
  setErrorHandler,
  setUnauthorizedHandler,
  toastError,
  type TokenResponse,
  type UnauthorizedHandler,
} from '@/shared/api'
import { createSessionRefreshHandler } from '@/shared/api/session-refresh'
import { clearSessionState } from '@/shared/lib/session-cleanup'
import { useAuthStore } from '@/shared/stores/auth-store'

export interface SessionHandlerOptions {
  /** Injectable for tests; defaults to the real cookie-based `/auth/refresh` call. */
  refresh?: () => Promise<TokenResponse>
  /** Injectable for tests; defaults to the application query client. */
  queryClient?: QueryClient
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
  const refresh = options.refresh ?? (() => refreshSession())
  const queryClient = options.queryClient ?? defaultQueryClient
  const onSessionExpired = options.onSessionExpired ?? redirectToLogin

  const handler = createSessionRefreshHandler({
    refresh,
    getSession: () => {
      const state = useAuthStore.getState()

      return {
        accessToken: state.accessToken,
        sessionGeneration: state.sessionGeneration,
      }
    },
    updateAccessToken: (accessToken) => useAuthStore.getState().updateTokens({ accessToken }),
    expire: () => {
      clearSessionState({ queryClient })
      onSessionExpired()
    },
  })

  setUnauthorizedHandler(handler, handler.onRetryUnauthorized)
  setErrorHandler(toastError)

  return handler
}
