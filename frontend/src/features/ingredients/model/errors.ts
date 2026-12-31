import { errorMessageFor, isApiError } from '@/shared/api'
import { normalizeFieldName, UNEXPECTED_OPERATION_MESSAGE } from '@/shared/lib'

export interface IngredientErrorView {
  form: string | null
  field: string | null
}

export const UNEXPECTED_INGREDIENT_MESSAGE = UNEXPECTED_OPERATION_MESSAGE

const INGREDIENT_ERROR_BY_TYPE: Record<string, IngredientErrorView> = {
  'urn:foodstore:error:ingredient-in-use': {
    form: 'No se puede eliminar el ingrediente porque está asociado a productos activos. Quitalo de esos productos primero.',
    field: null,
  },
  'urn:foodstore:error:duplicate-ingredient': {
    form: 'Ya existe un ingrediente con ese nombre.',
    field: null,
  },
  'urn:foodstore:error:ingredient-not-found': {
    form: 'El ingrediente no existe o ya fue eliminado.',
    field: null,
  },
  'urn:foodstore:error:ingredient-name-required': {
    form: null,
    field: 'El nombre del ingrediente es obligatorio.',
  },
  'urn:foodstore:error:ingredient-name-too-long': {
    form: null,
    field: 'El nombre del ingrediente no puede superar los 100 caracteres.',
  },
}

const INGREDIENT_ERROR_BY_DETAIL: Record<string, IngredientErrorView> = {
  'An ingredient with this name already exists.':
    INGREDIENT_ERROR_BY_TYPE['urn:foodstore:error:duplicate-ingredient'],
  'Ingredient has active associated products; remove it from those products first.':
    INGREDIENT_ERROR_BY_TYPE['urn:foodstore:error:ingredient-in-use'],
}

export function mapIngredientError(error: unknown): IngredientErrorView {
  if (!error) return { form: null, field: null }
  if (!isApiError(error)) return { form: UNEXPECTED_INGREDIENT_MESSAGE, field: null }

  const byType = INGREDIENT_ERROR_BY_TYPE[error.type]
  if (byType) return byType

  if (error.detail) {
    const byDetail = INGREDIENT_ERROR_BY_DETAIL[error.detail]
    if (byDetail) return byDetail
  }

  const nombreError = error.errors.find((e) => normalizeFieldName(e.field) === 'nombre')
  if (nombreError) return { form: null, field: nombreError.message }

  if (error.status === 409) {
    return { form: error.detail ?? 'Ya existe un ingrediente con ese nombre.', field: null }
  }

  if (error.status === 403 || error.status === 404 || error.status >= 500 || error.status === 0) {
    return { form: errorMessageFor(error).message, field: null }
  }

  return { form: error.detail ?? error.title ?? UNEXPECTED_INGREDIENT_MESSAGE, field: null }
}
