import { describe, expect, it } from 'vitest'

import { ApiError, type ActualizarConfiguracionPayload } from '@/shared/api'

import { mapConfigError } from './errors'

function apiError(
  status: number,
  overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
) {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
    ...overrides,
  })
}

const PAYLOAD: ActualizarConfiguracionPayload = {
  items: [
    { clave: 'costo_envio', valor: '60.00' },
    { clave: 'zona_entrega', valor: 'Rosario' },
  ],
}

describe('mapConfigError', () => {
  it('returns an empty view without an error', () => {
    expect(mapConfigError(undefined)).toEqual({ form: null, fields: {} })
  })

  it('maps item value errors to the sent key when the payload is provided', () => {
    const view = mapConfigError(
      apiError(400, {
        detail: 'Invalid configuration data.',
        errors: [{ field: 'items.0.valor', message: 'Value must not be empty.' }],
      }),
      PAYLOAD,
    )

    expect(view).toEqual({
      form: null,
      fields: { costo_envio: 'Value must not be empty.' },
    })
  })

  it('maps body-prefixed item errors emitted by FastAPI validation handlers', () => {
    const view = mapConfigError(
      apiError(400, {
        detail: 'Invalid configuration data.',
        errors: [
          { field: 'body.items.0.valor', message: 'Value must be a decimal.' },
          { field: 'body.items.1.clave', message: 'Unknown configuration key "x".' },
        ],
      }),
      PAYLOAD,
    )

    expect(view).toEqual({
      form: 'Unknown configuration key "x".',
      fields: { costo_envio: 'Value must be a decimal.' },
    })
  })

  it('keeps the raw field path for value errors when no payload is provided', () => {
    const view = mapConfigError(
      apiError(400, {
        errors: [{ field: 'items.0.valor', message: 'Invalid value.' }],
      }),
    )

    expect(view).toEqual({
      form: null,
      fields: { 'items.0.valor': 'Invalid value.' },
    })
  })

  it('maps item key errors to form-level messages', () => {
    const view = mapConfigError(
      apiError(400, {
        detail: 'Invalid configuration data.',
        errors: [
          { field: 'items.0.clave', message: 'Unknown configuration key "x".' },
          { field: 'items.1.valor', message: 'Value must be a number.' },
        ],
      }),
      PAYLOAD,
    )

    expect(view).toEqual({
      form: 'Unknown configuration key "x".',
      fields: { zona_entrega: 'Value must be a number.' },
    })
  })

  it('joins multiple key errors in the form message', () => {
    const view = mapConfigError(
      apiError(400, {
        errors: [
          { field: 'items.0.clave', message: 'Unknown key "a".' },
          { field: 'items.1.clave', message: 'Duplicate key "b".' },
        ],
      }),
      PAYLOAD,
    )

    expect(view).toEqual({ form: 'Unknown key "a". Duplicate key "b".', fields: {} })
  })

  it('uses the mapped message when a 400 has no item field errors', () => {
    const view = mapConfigError(
      apiError(400, {
        detail: 'The request is invalid.',
        errors: [{ field: 'body.items', message: 'List should have at least 1 item' }],
      }),
    )

    expect(view).toEqual({ form: 'The request is invalid.', fields: {} })
  })

  it('maps non-400 statuses through the shared error messages', () => {
    expect(mapConfigError(apiError(403))).toEqual({
      form: 'No tenés permisos para esta acción',
      fields: {},
    })
    expect(mapConfigError(apiError(500))).toEqual({
      form: 'Error interno, intentá de nuevo más tarde',
      fields: {},
    })
  })

  it('maps a non-API error through the shared network message', () => {
    expect(mapConfigError(new Error('boom'))).toEqual({
      form: 'No pudimos conectar con el servidor. Revisá tu conexión',
      fields: {},
    })
  })
})
