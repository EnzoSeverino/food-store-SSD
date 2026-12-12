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
}

export type UnauthorizedHandler = (
  error: ApiError,
  config: RetryableConfig,
) => Promise<boolean> | boolean

export interface CreateApiClientOptions {
  baseURL: string
  getAccessToken: () => string | null
  onUnauthorized?: UnauthorizedHandler
  adapter?: AxiosAdapter
}

export const API_TIMEOUT_MS = 15_000

export function createApiClient(options: CreateApiClientOptions): AxiosInstance {
  const instance = axios.create({
    baseURL: options.baseURL,
    timeout: API_TIMEOUT_MS,
    adapter: options.adapter,
  })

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

      if (apiError.status !== 401 || !config) {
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
