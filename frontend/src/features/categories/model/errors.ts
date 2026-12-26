import { isApiError } from '@/shared/api'
import { normalizeFieldName } from '@/shared/lib'

export interface CategoryErrorView {
  form: string | null
  field: string | null
  parentField: string | null
}

export const UNEXPECTED_CATEGORY_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

export function mapCategoryError(error: unknown): CategoryErrorView {
  if (!error) return { form: null, field: null, parentField: null }
  if (!isApiError(error))
    return { form: UNEXPECTED_CATEGORY_MESSAGE, field: null, parentField: null }

  const nombreError = error.errors.find((e) => normalizeFieldName(e.field) === 'nombre')
  const padreError = error.errors.find((e) => normalizeFieldName(e.field) === 'padre_id')
  if (nombreError || padreError) {
    return {
      form: null,
      field: nombreError?.message ?? null,
      parentField: padreError?.message ?? null,
    }
  }

  if (error.status === 409) {
    return {
      form: error.detail ?? 'La categoría no se puede eliminar en este estado.',
      field: null,
      parentField: null,
    }
  }

  return {
    form: error.detail ?? error.title ?? UNEXPECTED_CATEGORY_MESSAGE,
    field: null,
    parentField: null,
  }
}
