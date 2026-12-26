import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import { mapCategoryError, UNEXPECTED_CATEGORY_MESSAGE } from './errors'

describe('mapCategoryError', () => {
  it('returns empty fields when error is falsy', () => {
    expect(mapCategoryError(null)).toEqual({ form: null, field: null, parentField: null })
  })

  it('maps nombre field validation errors', () => {
    const error = new ApiError({
      type: 'urn:foodstore:error:validation',
      title: 'Bad Request',
      status: 400,
      detail: 'Invalid category',
      errors: [{ field: 'body.nombre', message: 'Nombre duplicado.' }],
    })

    expect(mapCategoryError(error)).toEqual({
      form: null,
      field: 'Nombre duplicado.',
      parentField: null,
    })
  })

  it('maps padre_id field validation errors', () => {
    const error = new ApiError({
      type: 'urn:foodstore:error:validation',
      title: 'Bad Request',
      status: 400,
      detail: 'Cycle detected',
      errors: [{ field: 'body.padre_id', message: 'No puede ser su propio padre.' }],
    })

    expect(mapCategoryError(error)).toEqual({
      form: null,
      field: null,
      parentField: 'No puede ser su propio padre.',
    })
  })

  it('maps 409 conflicts and non-API errors', () => {
    const conflict = new ApiError({
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      status: 409,
      detail: 'Tiene subcategorías activas.',
      errors: [],
    })

    expect(mapCategoryError(conflict)).toEqual({
      form: 'Tiene subcategorías activas.',
      field: null,
      parentField: null,
    })
    expect(mapCategoryError(new Error('boom'))).toEqual({
      form: UNEXPECTED_CATEGORY_MESSAGE,
      field: null,
      parentField: null,
    })
  })
})
