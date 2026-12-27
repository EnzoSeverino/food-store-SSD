import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import { mapProductError, UNEXPECTED_PRODUCT_MESSAGE } from './errors'

describe('mapProductError', () => {
  it('returns empty view for falsy error', () => {
    expect(mapProductError(null)).toEqual({ form: null, field: null })
  })

  it('maps unknown errors to generic form message', () => {
    expect(mapProductError(new Error('boom'))).toEqual({
      form: UNEXPECTED_PRODUCT_MESSAGE,
      field: null,
    })
  })

  it('maps field errors with normalized names', () => {
    const error = new ApiError({
      status: 400,
      type: 'urn:foodstore:error:validation',
      title: 'Validation Error',
      errors: [{ field: 'body.precio_base', message: 'must be greater than 0' }],
    })

    expect(mapProductError(error)).toEqual({
      form: null,
      field: 'precio_base: must be greater than 0',
    })
  })

  it('maps stock conflicts to form message', () => {
    const error = new ApiError({
      status: 409,
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      detail: 'Stock would become negative.',
    })

    expect(mapProductError(error)).toEqual({ form: 'Stock would become negative.', field: null })
  })

  it('maps negative-stock type_slug to Spanish copy', () => {
    const error = new ApiError({
      status: 409,
      type: 'urn:foodstore:error:negative-stock',
      title: 'Conflict',
      detail: 'Stock adjustment would result in negative stock.',
    })

    expect(mapProductError(error)).toEqual({
      form: 'El ajuste dejaría el stock en negativo.',
      field: null,
    })
  })
})
