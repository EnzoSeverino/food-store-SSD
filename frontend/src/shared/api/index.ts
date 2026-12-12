export { api, createApiClient, setUnauthorizedHandler, API_TIMEOUT_MS } from './client'
export type { CreateApiClientOptions, RetryableConfig, UnauthorizedHandler } from './client'
export { login, register, refresh, logout, me } from './auth'
export type {
  AuthUserResponse,
  LoginPayload,
  LogoutPayload,
  RefreshPayload,
  RegisterPayload,
  TokenResponse,
} from './auth'
export {
  ApiError,
  isApiError,
  toApiError,
  NETWORK_ERROR_TYPE,
  NETWORK_ERROR_TITLE,
  UNEXPECTED_ERROR_TYPE,
} from './problems'
export type { FieldError, ProblemDetails } from './problems'
