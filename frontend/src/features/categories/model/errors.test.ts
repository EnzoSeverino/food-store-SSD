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

  it.each([
    [
      'urn:foodstore:error:duplicate-category',
      400,
      {
        form: null,
        field: 'Ya existe una categoría con ese nombre en el mismo nivel.',
        parentField: null,
      },
    ],
    [
      'urn:foodstore:error:category-name-required',
      400,
      { form: null, field: 'El nombre de la categoría es obligatorio.', parentField: null },
    ],
    [
      'urn:foodstore:error:category-name-too-long',
      400,
      {
        form: null,
        field: 'El nombre de la categoría no puede superar los 100 caracteres.',
        parentField: null,
      },
    ],
    [
      'urn:foodstore:error:category-self-parent',
      400,
      {
        form: null,
        field: null,
        parentField: 'Una categoría no puede ser su propia categoría padre.',
      },
    ],
    [
      'urn:foodstore:error:category-cycle',
      400,
      {
        form: null,
        field: null,
        parentField: 'No podés mover una categoría dentro de una de sus propias subcategorías.',
      },
    ],
    [
      'urn:foodstore:error:parent-category-not-found',
      404,
      {
        form: null,
        field: null,
        parentField: 'La categoría padre seleccionada no existe o fue eliminada.',
      },
    ],
    [
      'urn:foodstore:error:category-has-children',
      409,
      {
        form: 'No se puede eliminar la categoría porque tiene subcategorías activas. Reasignalas o eliminalas primero.',
        field: null,
        parentField: null,
      },
    ],
    [
      'urn:foodstore:error:category-has-products',
      409,
      {
        form: 'No se puede eliminar la categoría porque tiene productos activos asociados. Reasignalos primero.',
        field: null,
        parentField: null,
      },
    ],
    [
      'urn:foodstore:error:category-not-found',
      404,
      {
        form: 'La categoría no existe o ya fue eliminada.',
        field: null,
        parentField: null,
      },
    ],
  ])('maps %s to Spanish copy', (type, status, expected) => {
    const error = new ApiError({ type, title: 'Error', status, detail: 'English backend detail' })

    expect(mapCategoryError(error)).toEqual(expected)
  })

  it('translates known English detail messages as fallback when type_slug is generic', () => {
    const duplicate = new ApiError({
      type: 'urn:foodstore:error:validation',
      title: 'Bad Request',
      status: 400,
      detail: 'A category with this name already exists at the same level.',
    })
    const hasProducts = new ApiError({
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      status: 409,
      detail: 'Category has active associated products; reassign them first.',
    })

    expect(mapCategoryError(duplicate)).toEqual({
      form: null,
      field: 'Ya existe una categoría con ese nombre en el mismo nivel.',
      parentField: null,
    })
    expect(mapCategoryError(hasProducts)).toEqual({
      form: 'No se puede eliminar la categoría porque tiene productos activos asociados. Reasignalos primero.',
      field: null,
      parentField: null,
    })
  })
})
