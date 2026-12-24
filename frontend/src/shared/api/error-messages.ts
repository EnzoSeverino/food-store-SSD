import {
  NETWORK_ERROR_TYPE,
  UNEXPECTED_ERROR_TYPE,
  type ApiError,
  type FieldError,
} from './problems'

export const ERROR_MESSAGES = {
  forbidden: 'No tenés permisos para esta acción',
  notFound: 'Recurso no encontrado',
  tooManyRequests: 'Demasiadas solicitudes, esperá un momento',
  serviceUnavailable:
    'El servicio no está disponible temporalmente. Intentá de nuevo en unos momentos',
  server: 'Error interno, intentá de nuevo más tarde',
  network: 'No pudimos conectar con el servidor. Revisá tu conexión',
  unexpected: 'Ocurrió un error inesperado.',
} as const

export interface ErrorMessage {
  message: string
  fields: FieldError[]
}

function fallbackMessage(error: ApiError): string {
  return error.detail ?? error.title ?? ERROR_MESSAGES.unexpected
}

/**
 * Translates an ApiError into the user-facing message required by the
 * http-client spec. Field-level 400s keep every original field/message pair so
 * forms can render them next to their inputs instead of a generic message.
 */
export function errorMessageFor(error: ApiError): ErrorMessage {
  if (error.status === 0 || error.type === NETWORK_ERROR_TYPE) {
    return { message: ERROR_MESSAGES.network, fields: [] }
  }

  if (error.status === 400) {
    return {
      message: fallbackMessage(error),
      fields: error.errors,
    }
  }

  if (error.status === 401) {
    return { message: fallbackMessage(error), fields: [] }
  }

  if (error.status === 403) {
    return { message: ERROR_MESSAGES.forbidden, fields: [] }
  }

  if (error.status === 404) {
    return { message: ERROR_MESSAGES.notFound, fields: [] }
  }

  if (error.status === 429) {
    return { message: ERROR_MESSAGES.tooManyRequests, fields: [] }
  }

  if (error.status === 502 || error.status === 503) {
    return { message: ERROR_MESSAGES.serviceUnavailable, fields: [] }
  }

  if (error.status >= 500) {
    return { message: ERROR_MESSAGES.server, fields: [] }
  }

  if (error.type === UNEXPECTED_ERROR_TYPE) {
    return { message: ERROR_MESSAGES.unexpected, fields: [] }
  }

  return { message: fallbackMessage(error), fields: [] }
}
