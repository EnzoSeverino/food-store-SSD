import { describe, expect, it } from 'vitest'

import { ApiError, NETWORK_ERROR_TYPE } from '@/shared/api'

import { UNEXPECTED_METRIC_ERROR, mapMetricError } from './errors'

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

describe('mapMetricError', () => {
  it('returns the unexpected message when there is no error', () => {
    expect(mapMetricError(undefined)).toBe(UNEXPECTED_METRIC_ERROR)
    expect(mapMetricError(null)).toBe(UNEXPECTED_METRIC_ERROR)
  })

  it('returns the unexpected message for non-ApiError values', () => {
    expect(mapMetricError(new Error('boom'))).toBe(UNEXPECTED_METRIC_ERROR)
    expect(mapMetricError('boom')).toBe(UNEXPECTED_METRIC_ERROR)
  })

  it('maps 400 field errors to the first field message', () => {
    expect(
      mapMetricError(
        apiError(400, {
          errors: [
            { field: 'query.desde', message: 'Input should be a valid date' },
            { field: 'query.hasta', message: 'Another error' },
          ],
        }),
      ),
    ).toBe('Input should be a valid date')
  })

  it('maps the inverted range field error', () => {
    expect(
      mapMetricError(
        apiError(400, {
          detail: 'Invalid date range.',
          errors: [
            {
              field: 'hasta',
              message: 'Start date must be on or before end date.',
            },
          ],
        }),
      ),
    ).toBe('Start date must be on or before end date.')
  })

  it('falls back to the shared message for a 400 without field errors', () => {
    expect(mapMetricError(apiError(400, { detail: 'Invalid request.' }))).toBe('Invalid request.')
  })

  it.each([
    [403, 'No tenés permisos para esta acción'],
    [500, 'Error interno, intentá de nuevo más tarde'],
    [429, 'Demasiadas solicitudes, esperá un momento'],
    [404, 'Recurso no encontrado'],
  ])('maps status %s to the shared error message', (status, expected) => {
    expect(mapMetricError(apiError(status))).toBe(expected)
  })

  it('maps network errors to the shared network message', () => {
    expect(mapMetricError(apiError(0, { type: NETWORK_ERROR_TYPE }))).toBe(
      'No pudimos conectar con el servidor. Revisá tu conexión',
    )
  })

  it('uses the error detail for 401 responses', () => {
    expect(mapMetricError(apiError(401, { detail: 'Invalid token' }))).toBe('Invalid token')
  })
})
