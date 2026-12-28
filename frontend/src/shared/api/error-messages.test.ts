import { describe, expect, it } from 'vitest'

import { ERROR_MESSAGES, errorMessageFor } from '@/shared/api/error-messages'
import { ApiError, UNEXPECTED_ERROR_TYPE } from '@/shared/api/problems'

function apiError(
  status: number,
  overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
): ApiError {
  return new ApiError({
    status,
    type: 'urn:foodstore:error:test',
    title: 'Título del servidor',
    ...overrides,
  })
}

describe('errorMessageFor', () => {
  it('maps 403 to the permissions message', () => {
    expect(errorMessageFor(apiError(403))).toEqual({
      message: 'No tenés permisos para esta acción',
      fields: [],
    })
  })

  it('maps 404 to the not-found message', () => {
    expect(errorMessageFor(apiError(404))).toEqual({
      message: 'Recurso no encontrado',
      fields: [],
    })
  })

  it('maps 429 to the rate-limit message', () => {
    expect(errorMessageFor(apiError(429))).toEqual({
      message: 'Demasiadas solicitudes, esperá un momento',
      fields: [],
    })
  })

  it.each([502, 503])('maps %s to the service unavailable message', (status) => {
    expect(errorMessageFor(apiError(status))).toEqual({
      message: ERROR_MESSAGES.serviceUnavailable,
      fields: [],
    })
  })

  it('maps 500 to the server message', () => {
    expect(errorMessageFor(apiError(500))).toEqual({
      message: 'Error interno, intentá de nuevo más tarde',
      fields: [],
    })
  })

  it('maps a network failure to the connection message', () => {
    expect(errorMessageFor(apiError(0, { type: 'urn:foodstore:error:network' }))).toEqual({
      message: 'No pudimos conectar con el servidor. Revisá tu conexión',
      fields: [],
    })
  })

  it('keeps every field error of a 400 and does not replace it', () => {
    const fields = [
      { field: 'body.email', message: 'El email no es válido.' },
      { field: 'body.password', message: 'La contraseña es insegura.' },
    ]

    expect(
      errorMessageFor(
        apiError(400, {
          detail: 'Revisá los datos ingresados',
          errors: fields,
        }),
      ),
    ).toEqual({
      message: 'Revisá los datos ingresados',
      fields,
    })
  })

  it('maps a 400 without field errors to its detail', () => {
    expect(errorMessageFor(apiError(400, { detail: 'Datos inválidos' }))).toEqual({
      message: 'Datos inválidos',
      fields: [],
    })
  })

  it('maps a non-conforming body by status when it is a 503', () => {
    expect(
      errorMessageFor(
        apiError(503, {
          type: UNEXPECTED_ERROR_TYPE,
          title: 'El servidor no pudo procesar la solicitud.',
        }),
      ),
    ).toEqual({
      message: ERROR_MESSAGES.serviceUnavailable,
      fields: [],
    })
  })

  it('maps a non-conforming body with an unknown status to the generic message', () => {
    expect(
      errorMessageFor(
        apiError(418, {
          type: UNEXPECTED_ERROR_TYPE,
          title: 'Ocurrió un error inesperado.',
        }),
      ),
    ).toEqual({
      message: ERROR_MESSAGES.unexpected,
      fields: [],
    })
  })

  it('maps 401 to its detail without a global message', () => {
    expect(errorMessageFor(apiError(401, { detail: 'Credenciales inválidas' }))).toEqual({
      message: 'Credenciales inválidas',
      fields: [],
    })
  })
})
