import axios from 'axios'

export interface FieldError {
  field: string
  message: string
}

export interface ProblemDetails {
  type: string
  title: string
  status: number
  detail?: string
  instance?: string
  errors?: FieldError[]
}

export const NETWORK_ERROR_TYPE = 'urn:foodstore:error:network'
export const UNEXPECTED_ERROR_TYPE = 'urn:foodstore:error:unexpected'
export const CANCELED_ERROR_TYPE = 'urn:foodstore:error:canceled'
export const NETWORK_ERROR_TITLE = 'No se pudo conectar con el servidor'

interface ApiErrorInit {
  status: number
  type: string
  title: string
  detail?: string
  instance?: string
  errors?: FieldError[]
  cause?: unknown
}

export class ApiError extends Error {
  readonly status: number
  readonly type: string
  readonly title: string
  readonly detail?: string
  readonly instance?: string
  readonly errors: FieldError[]
  readonly cause?: unknown

  constructor(init: ApiErrorInit) {
    super(init.title)
    this.name = 'ApiError'
    this.status = init.status
    this.type = init.type
    this.title = init.title
    this.detail = init.detail
    this.instance = init.instance
    this.errors = init.errors ?? []
    this.cause = init.cause
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export function isCanceledError(error: unknown): boolean {
  if (axios.isCancel(error)) {
    return true
  }

  if (axios.isAxiosError(error) && error.code === 'ERR_CANCELED') {
    return true
  }

  return isApiError(error) && error.type === CANCELED_ERROR_TYPE
}

function normalizeErrors(raw: unknown): FieldError[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const errors: FieldError[] = []

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) {
      continue
    }

    const { field, message } = item as Record<string, unknown>

    if (typeof field !== 'string' || typeof message !== 'string') {
      continue
    }

    errors.push({ field, message })
  }

  return errors
}

function fallbackTitle(status: number): string {
  if (status === 400) return 'La solicitud no es válida.'
  if (status === 401) return 'La sesión no es válida o expiró.'
  if (status === 403) return 'No tenés permisos para realizar esta acción.'
  if (status === 404) return 'No se encontró el recurso solicitado.'
  if (status === 429) return 'Demasiadas solicitudes. Intentá de nuevo en unos segundos.'
  if (status >= 500) return 'El servidor no pudo procesar la solicitud.'
  return 'Ocurrió un error inesperado.'
}

function readProblemDetails(body: unknown, httpStatus: number): ProblemDetails | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const { type, title, status, detail, instance, errors } = body as Record<string, unknown>

  if (typeof type !== 'string' || type.length === 0) {
    return null
  }

  if (typeof title !== 'string' || title.length === 0) {
    return null
  }

  return {
    type,
    title,
    status: typeof status === 'number' ? status : httpStatus,
    detail: typeof detail === 'string' ? detail : undefined,
    instance: typeof instance === 'string' ? instance : undefined,
    errors: normalizeErrors(errors),
  }
}

export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) {
    return error
  }

  if (isCanceledError(error)) {
    return new ApiError({
      status: 0,
      type: CANCELED_ERROR_TYPE,
      title: 'Solicitud cancelada',
      cause: error,
    })
  }

  if (!axios.isAxiosError(error) || !error.response) {
    return new ApiError({
      status: 0,
      type: NETWORK_ERROR_TYPE,
      title: NETWORK_ERROR_TITLE,
      cause: error,
    })
  }

  const httpStatus = error.response.status
  const problem = readProblemDetails(error.response.data, httpStatus)

  if (problem) {
    return new ApiError({
      status: problem.status,
      type: problem.type,
      title: problem.title,
      detail: problem.detail,
      instance: problem.instance,
      errors: problem.errors,
      cause: error,
    })
  }

  return new ApiError({
    status: httpStatus,
    type: UNEXPECTED_ERROR_TYPE,
    title: fallbackTitle(httpStatus),
    cause: error,
  })
}
