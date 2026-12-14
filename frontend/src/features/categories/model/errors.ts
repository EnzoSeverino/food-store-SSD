import { isApiError } from '@/shared/api'

export interface CategoryErrorView {
  form: string | null
  field: string | null
}

export const UNEXPECTED_CATEGORY_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

function normalizeFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) return field.slice(prefix.length)
  }
  return field
}

export function mapCategoryError(error: unknown): CategoryErrorView {
  if (!error) return { form: null, field: null }
  if (!isApiError(error)) return { form: UNEXPECTED_CATEGORY_MESSAGE, field: null }

  const nombreError = error.errors.find((e) => normalizeFieldName(e.field) === 'nombre')
  if (nombreError) return { form: null, field: nombreError.message }

  if (error.status === 409) {
    return { form: error.detail ?? 'La categoría no se puede eliminar en este estado.', field: null }
  }

  return { form: error.detail ?? error.title ?? UNEXPECTED_CATEGORY_MESSAGE, field: null }
}
