import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios'

import { toApiError, type ApiError } from '@/shared/api/problems'
import { loadEnv } from '@/shared/config/env'
import { useAuthStore } from '@/shared/stores/auth-store'

export interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  /**
   * Endpoints that create, renew or end a session opt out of the 401 refresh
   * flow so bad credentials never trigger a renewal or a logout.
   */
  skipAuthRefresh?: boolean
}

export type UnauthorizedHandler = (
  error: ApiError,
  config: RetryableConfig,
) => Promise<boolean> | boolean

export type ErrorHandler = (error: ApiError) => void

export interface CreateApiClientOptions {
  baseURL: string
  getAccessToken: () => string | null
  onUnauthorized?: UnauthorizedHandler
  /**
   * Notified once per final error (never for a recovered 401). Falls back to the
   * global handler installed with `setErrorHandler`.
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
    adapter: options.adapter,
  })

  function notifyError(error: ApiError): void {
    if (options.onError) {
      options.onError(error)
      return
    }

    errorHandler?.(error)
  }

  instance.interceptors.request.use((config) => {
    const token = options.getAccessToken()

    if (token) {
      config.headers = AxiosHeaders.from(config.headers)
      config.headers.set('Authorization', `Bearer ${token}`)
    }

    return config
  })

  instance.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      const apiError = toApiError(error)
      const config = axios.isAxiosError(error)
        ? (error.config as RetryableConfig | undefined)
        : undefined

      if (apiError.status !== 401) {
        notifyError(apiError)
        return Promise.reject(apiError)
      }

      if (!config) {
        return Promise.reject(apiError)
      }

      if (config.skipAuthRefresh === true) {
        return Promise.reject(apiError)
      }

      if (config._retry === true) {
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

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

function loadApiBaseUrl(): string {
  const result = loadEnv()

  return result.ok ? result.env.apiBaseUrl : ''
}

export const api = createApiClient({
  baseURL: loadApiBaseUrl(),
  getAccessToken: () => useAuthStore.getState().accessToken,
  onUnauthorized: async (error, config) => {
    if (!unauthorizedHandler) {
      useAuthStore.getState().logout()
      return false
    }

    return unauthorizedHandler(error, config)
  },
})
