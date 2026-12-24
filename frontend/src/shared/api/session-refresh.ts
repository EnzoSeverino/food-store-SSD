import axios from 'axios'

import type { RetryableConfig, UnauthorizedHandler } from './client'
import { isApiError, type ApiError } from './problems'

export interface SessionSnapshot {
  accessToken: string | null
  sessionGeneration: number
}

export interface SessionRefreshDeps {
  refresh: () => Promise<{ access_token: string }>
  getSession: () => SessionSnapshot
  updateAccessToken: (accessToken: string) => void
  expire: () => void | Promise<void>
}

export type SessionRefreshHandler = UnauthorizedHandler & {
  onRetryUnauthorized: (error: ApiError, config: RetryableConfig) => Promise<void>
}

function bearerTokenFrom(config: RetryableConfig): string | null {
  const raw =
    typeof config.headers?.get === 'function'
      ? config.headers.get('Authorization')
      : (config.headers as Record<string, unknown> | undefined)?.Authorization

  if (typeof raw !== 'string') {
    return null
  }

  return raw.startsWith('Bearer ') ? raw.slice('Bearer '.length) : null
}

function errorStatusOf(error: unknown): number | null {
  if (isApiError(error)) {
    return error.status
  }

  if (axios.isAxiosError(error)) {
    return error.response?.status ?? 0
  }

  return null
}

function isAuthRejection(error: unknown): boolean {
  const status = errorStatusOf(error)
  return status === 401 || status === 403
}

/**
 * Builds the `setUnauthorizedHandler` coordinator: a single refresh per burst,
 * never replays across sessions or after logout, skips redundant refreshes when
 * another request already rotated the token, and only expires the session on
 * explicit 401/403 refresh rejections (preserving the session on network/5xx).
 */
export function createSessionRefreshHandler({
  refresh,
  getSession,
  updateAccessToken,
  expire,
}: SessionRefreshDeps): SessionRefreshHandler {
  let pending: { generation: number; promise: Promise<boolean> } | null = null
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

  function renew(startedGeneration: number): Promise<boolean> {
    if (pending && pending.generation === startedGeneration) {
      return pending.promise
    }

    let promise!: Promise<boolean>
    promise = (async () => {
      try {
        const tokens = await refresh()
        const current = getSession()

        if (current.sessionGeneration !== startedGeneration || current.accessToken === null) {
          return false
        }

        updateAccessToken(tokens.access_token)
        return true
      } catch (error) {
        const current = getSession()

        if (current.sessionGeneration !== startedGeneration) {
          return false
        }

        if (isAuthRejection(error)) {
          return expireOnce()
        }

        return false
      } finally {
        if (pending?.promise === promise) {
          pending = null
        }
      }
    })()

    pending = { generation: startedGeneration, promise }

    return promise
  }

  const handler = (async (_error: ApiError, config: RetryableConfig) => {
    const current = getSession()

    if (
      config._sessionGeneration !== undefined &&
      config._sessionGeneration !== current.sessionGeneration
    ) {
      return false
    }

    const failedToken = bearerTokenFrom(config)

    if (!current.accessToken) {
      if (failedToken) {
        return false
      }
      return expireOnce()
    }

    if (failedToken && current.accessToken !== failedToken) {
      return true
    }

    return renew(current.sessionGeneration)
  }) as SessionRefreshHandler

  handler.onRetryUnauthorized = async (_error: ApiError, config: RetryableConfig) => {
    const current = getSession()

    if (
      config._sessionGeneration !== undefined &&
      config._sessionGeneration !== current.sessionGeneration
    ) {
      return
    }

    await expireOnce()
  }

  return handler
}
