import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

import { isCanceledError, toApiError, type ApiError } from '@/shared/api/problems'
import { loadEnv } from '@/shared/config/env'
import { useAuthStore } from '@/shared/stores/auth-store'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /**
     * Endpoints that create, renew or end a session opt out of the 401 refresh
     * flow so bad credentials never trigger a renewal or a logout.
     */
    skipAuthRefresh?: boolean
    /** Suppresses the global error toast when the caller handles errors inline. */
    skipErrorToast?: boolean
  }
}

export interface RequestOptions {
  signal?: AbortSignal
}

export interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  _sessionGeneration?: number
  skipAuthRefresh?: boolean
  skipErrorToast?: boolean
}

export type UnauthorizedHandler = (
  error: ApiError,
  config: RetryableConfig,
) => Promise<boolean> | boolean

export type RetryUnauthorizedHandler = (
  error: ApiError,
  config: RetryableConfig,
) => Promise<void> | void

export type ErrorHandler = (error: ApiError) => void

export interface CreateApiClientOptions {
  baseURL: string
  getAccessToken: () => string | null
  getSessionGeneration?: () => number
  onUnauthorized?: UnauthorizedHandler
  onRetryUnauthorized?: RetryUnauthorizedHandler
  /**
   * Notified once per final error (never for a recovered 401, canceled request
   * or `skipErrorToast: true`). Falls back to the global handler installed with
   * `setErrorHandler`.
   */
  onError?: ErrorHandler
  adapter?: AxiosAdapter
}

export const API_TIMEOUT_MS = 15_000

let errorHandler: ErrorHandler | null = null

export function setErrorHandler(handler: ErrorHandler | null): void {
  errorHandler = handler
}

export function createApiClient(options: CreateApiClientOptions): AxiosInstance {
  const instance = axios.create({
    baseURL: options.baseURL,
    timeout: API_TIMEOUT_MS,
    withCredentials: true,
    adapter: options.adapter,
  })

  function notifyError(error: ApiError): void {
    if (options.onError) {
      options.onError(error)
      return
    }

    errorHandler?.(error)
  }

  instance.interceptors.request.use((config: RetryableConfig) => {
    const token = options.getAccessToken()
    config.headers = AxiosHeaders.from(config.headers)

    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`)
    } else {
      config.headers.delete('Authorization')
    }

    config._sessionGeneration = options.getSessionGeneration?.()

    return config
  })

  instance.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (isCanceledError(error)) {
        return Promise.reject(error)
      }

      const apiError = toApiError(error)
      const config = axios.isAxiosError(error)
        ? (error.config as RetryableConfig | undefined)
        : undefined

      if (apiError.status !== 401) {
        if (config?.skipErrorToast !== true) {
          notifyError(apiError)
        }
        return Promise.reject(apiError)
      }

      if (!config) {
        return Promise.reject(apiError)
      }

      if (config.skipAuthRefresh === true) {
        return Promise.reject(apiError)
      }

      if (config._retry === true) {
        if (options.onRetryUnauthorized) {
          await options.onRetryUnauthorized(apiError, config)
        } else if (!options.onUnauthorized) {
          useAuthStore.getState().logout()
        }
        return Promise.reject(apiError)
      }

      if (!options.onUnauthorized) {
        useAuthStore.getState().logout()
        return Promise.reject(apiError)
      }

      const recovered = await options.onUnauthorized(apiError, config)

      if (!recovered) {
        return Promise.reject(apiError)
      }

      config._retry = true

      return instance.request(config)
    },
  )

  return instance
}

let unauthorizedHandler: UnauthorizedHandler | null = null
let retryUnauthorizedHandler: RetryUnauthorizedHandler | null = null

export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
  onRetryUnauthorized?: RetryUnauthorizedHandler | null,
): void {
  unauthorizedHandler = handler
  retryUnauthorizedHandler = onRetryUnauthorized ?? null
}

function loadApiBaseUrl(): string {
  const result = loadEnv()

  return result.ok ? result.env.apiBaseUrl : ''
}

export const api = createApiClient({
  baseURL: loadApiBaseUrl(),
  getAccessToken: () => useAuthStore.getState().accessToken,
  getSessionGeneration: () => useAuthStore.getState().sessionGeneration,
  onUnauthorized: async (error, config) => {
    if (!unauthorizedHandler) {
      useAuthStore.getState().logout()
      return false
    }

    return unauthorizedHandler(error, config)
  },
  onRetryUnauthorized: async (error, config) => {
    if (retryUnauthorizedHandler) {
      await retryUnauthorizedHandler(error, config)
      return
    }

    if (!unauthorizedHandler) {
      useAuthStore.getState().logout()
    }
  },
})
