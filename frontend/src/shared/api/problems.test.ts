import type { AxiosError } from 'axios'
import { describe, expect, it } from 'vitest'

import {
  ApiError,
  isApiError,
  NETWORK_ERROR_TYPE,
  toApiError,
  UNEXPECTED_ERROR_TYPE,
} from '@/shared/api/problems'

function axiosErrorWith(status: number, data: unknown): AxiosError {
  return {
    isAxiosError: true,
    name: 'AxiosError',
    message: 'Request failed',
    response: { status, data, statusText: '', headers: {}, config: {} },
    config: {},
    toJSON: () => ({}),
  } as unknown as AxiosError
}

const problemType = 'https://foodstore.example/errors/validation'

describe('toApiError', () => {
  it('keeps problem details and dotted field paths from a 400', () => {
    const error = toApiError(
      axiosErrorWith(400, {
        type: problemType,
        title: 'Error de validación',
        status: 400,
        detail: 'El cuerpo no es válido',
        instance: '/api/v1/pedidos',
        errors: [{ field: 'body.items.0.nombre', message: 'Es obligatorio' }],
      }),
    )

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.type).toBe(problemType)
    expect(error.title).toBe('Error de validación')
    expect(error.detail).toBe('El cuerpo no es válido')
    expect(error.instance).toBe('/api/v1/pedidos')
    expect(error.errors).toEqual([{ field: 'body.items.0.nombre', message: 'Es obligatorio' }])
  })

  it('returns an empty errors list when the problem has no member errors', () => {
    const error = toApiError(
      axiosErrorWith(500, { type: problemType, title: 'Falla interna', status: 500 }),
    )

    expect(error.status).toBe(500)
    expect(error.errors).toEqual([])
  })

  it('keeps the HTTP status and uses a synthetic type for a non-conforming body', () => {
    const error = toApiError(axiosErrorWith(502, '<html>Bad gateway</html>'))

    expect(error.status).toBe(502)
    expect(error.type).toBe(UNEXPECTED_ERROR_TYPE)
    expect(error.errors).toEqual([])
  })

  it('normalizes a network failure to status 0', () => {
    const error = toApiError({ isAxiosError: true, message: 'Network Error' })

    expect(error.status).toBe(0)
    expect(error.type).toBe(NETWORK_ERROR_TYPE)
  })

  it('discards field errors without field or message', () => {
    const error = toApiError(
      axiosErrorWith(400, {
        type: problemType,
        title: 'Error de validación',
        status: 400,
        errors: [
          { field: 'email', message: 'Formato inválido' },
          { field: 'nombre' },
          { message: 'Falta el campo' },
          'no-es-un-objeto',
          null,
        ],
      }),
    )

    expect(error.errors).toEqual([{ field: 'email', message: 'Formato inválido' }])
  })

  it('recognizes its own instance', () => {
    const error = toApiError(axiosErrorWith(404, {}))

    expect(isApiError(error)).toBe(true)
    expect(isApiError(new Error('otro'))).toBe(false)
    expect(toApiError(error)).toBe(error)
  })
})
