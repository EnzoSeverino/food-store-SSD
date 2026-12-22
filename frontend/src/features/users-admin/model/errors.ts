import { errorMessageFor, isApiError } from '@/shared/api'

export interface AdminUserErrorView {
  form: string | null
  fields: Record<string, string>
}

export const DUPLICATE_EMAIL_MESSAGE = 'Ya existe una cuenta con ese email.'
export const LAST_ADMIN_MESSAGE = 'No se puede quedar el sistema sin un administrador activo.'
export const UNEXPECTED_ADMIN_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

export function normalizeAdminFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) {
      return field.slice(prefix.length)
    }
  }

  return field
}

export function mapAdminUserError(error: unknown): AdminUserErrorView {
  if (!error) {
    return { form: null, fields: {} }
  }

  if (!isApiError(error)) {
    return { form: UNEXPECTED_ADMIN_MESSAGE, fields: {} }
  }

  if (error.status === 400) {
    const fields: Record<string, string> = {}

    for (const { field, message } of error.errors) {
      const normalized = normalizeAdminFieldName(field)
      const key =
        normalized === 'roles' || normalized.startsWith('roles.') ? 'roles' : normalized
      fields[key] = message
    }

    if (Object.keys(fields).length > 0) {
      return { form: null, fields }
    }

    return { form: errorMessageFor(error).message, fields: {} }
  }

  if (error.status === 409) {
    if (error.detail === 'Email already registered') {
      return { form: DUPLICATE_EMAIL_MESSAGE, fields: {} }
    }

    if (error.detail?.includes('ADMIN')) {
      return { form: LAST_ADMIN_MESSAGE, fields: {} }
    }

    return { form: errorMessageFor(error).message, fields: {} }
  }

  return { form: errorMessageFor(error).message, fields: {} }
}
