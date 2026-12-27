import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import { mapIngredientError, UNEXPECTED_INGREDIENT_MESSAGE } from './errors'

describe('mapIngredientError', () => {
  it('returns empty view for falsy error', () => {
    expect(mapIngredientError(null)).toEqual({ form: null, field: null })
  })

  it('maps non-API errors to unexpected Spanish message', () => {
    expect(mapIngredientError(new Error('boom'))).toEqual({
      form: UNEXPECTED_INGREDIENT_MESSAGE,
      field: null,
    })
  })

  it.each([
    [
      'urn:foodstore:error:ingredient-in-use',
      409,
      {
        form: 'No se puede eliminar el ingrediente porque está asociado a productos activos. Quitalo de esos productos primero.',
        field: null,
      },
    ],
    [
      'urn:foodstore:error:duplicate-ingredient',
      409,
      { form: 'Ya existe un ingrediente con ese nombre.', field: null },
    ],
    [
      'urn:foodstore:error:ingredient-not-found',
      404,
      { form: 'El ingrediente no existe o ya fue eliminado.', field: null },
    ],
    [
      'urn:foodstore:error:ingredient-name-required',
      400,
      { form: null, field: 'El nombre del ingrediente es obligatorio.' },
    ],
    [
      'urn:foodstore:error:ingredient-name-too-long',
      400,
      { form: null, field: 'El nombre del ingrediente no puede superar los 100 caracteres.' },
    ],
  ])('maps %s to Spanish copy', (type, status, expected) => {
    const error = new ApiError({ type, title: 'Error', status, detail: 'English backend detail' })

    expect(mapIngredientError(error)).toEqual(expected)
  })

  it('maps known English detail fallback and nombre field errors', () => {
    const inUse = new ApiError({
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      status: 409,
      detail: 'Ingredient has active associated products; remove it from those products first.',
    })
    const fieldError = new ApiError({
      type: 'urn:foodstore:error:validation',
      title: 'Bad Request',
      status: 400,
      errors: [{ field: 'body.nombre', message: 'Campo requerido.' }],
    })

    expect(mapIngredientError(inUse)).toEqual({
      form: 'No se puede eliminar el ingrediente porque está asociado a productos activos. Quitalo de esos productos primero.',
      field: null,
    })
    expect(mapIngredientError(fieldError)).toEqual({
      form: null,
      field: 'Campo requerido.',
    })
  })
})
