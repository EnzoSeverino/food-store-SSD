import type { AuthTokens } from '@/shared/stores/auth-store'

import type { UnauthorizedHandler } from './client'

export interface SessionSnapshot {
  accessToken: string | null
  refreshToken: string | null
}

export interface SessionRefreshDeps {
  refresh: (payload: { refresh_token: string }) => Promise<{
    access_token: string
    refresh_token: string
  }>
  getSession: () => SessionSnapshot
  updateTokens: (tokens: AuthTokens) => void
  expire: () => void | Promise<void>
}

/**
 * Builds the `setUnauthorizedHandler` coordinator: a single refresh per burst,
 * every concurrent request waits for it, and only the refresh starter can end
 * the session. Tokens are stored only when the refresh token that started the
 * renewal is still the current one (logout or account switch wins).
 */
export function createSessionRefreshHandler({
  refresh,
  getSession,
  updateTokens,
  expire,
}: SessionRefreshDeps): UnauthorizedHandler {
  let pending: Promise<boolean> | null = null
  let expiring: Promise<boolean> | null = null

  function expireOnce(): Promise<boolean> {
    if (!expiring) {
      expiring = (async () => {
        try {
          await expire()
        } finally {
          expiring = null
        }

        return false
      })()
    }

    return expiring
  }

  function renew(refreshToken: string): Promise<boolean> {
    if (pending) {
      return pending
    }

    pending = (async () => {
      try {
        const tokens = await refresh({ refresh_token: refreshToken })

        if (getSession().refreshToken === refreshToken) {
          updateTokens({
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
          })
        }

        return true
      } catch {
        return expireOnce()
      } finally {
        pending = null
      }
    })()

    return pending
  }

  return async () => {
    const { refreshToken } = getSession()

    if (!refreshToken) {
      return expireOnce()
    }

    return renew(refreshToken)
  }
}
