import { isApiError } from '@/shared/api'
import { normalizeFieldName } from '@/shared/lib'

export interface IngredientErrorView {
  form: string | null
  field: string | null
}

export const UNEXPECTED_INGREDIENT_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

export function mapIngredientError(error: unknown): IngredientErrorView {
  if (!error) return { form: null, field: null }
  if (!isApiError(error)) return { form: UNEXPECTED_INGREDIENT_MESSAGE, field: null }

  const nombreError = error.errors.find((e) => normalizeFieldName(e.field) === 'nombre')
  if (nombreError) return { form: null, field: nombreError.message }

  if (error.status === 409) {
    return { form: error.detail ?? 'Ya existe un ingrediente con ese nombre.', field: null }
  }

  return { form: error.detail ?? error.title ?? UNEXPECTED_INGREDIENT_MESSAGE, field: null }
}
