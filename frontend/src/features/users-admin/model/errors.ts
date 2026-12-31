import { errorMessageFor, isApiError } from '@/shared/api'
import { collectFieldErrors, normalizeFieldName, UNEXPECTED_OPERATION_MESSAGE } from '@/shared/lib'

export { normalizeFieldName as normalizeAdminFieldName }

export interface AdminUserErrorView {
  form: string | null
  fields: Record<string, string>
}

export const DUPLICATE_EMAIL_MESSAGE = 'Ya existe una cuenta con ese email.'
export const LAST_ADMIN_MESSAGE = 'No se puede quedar el sistema sin un administrador activo.'
export const UNEXPECTED_ADMIN_MESSAGE = UNEXPECTED_OPERATION_MESSAGE

export function mapAdminUserError(error: unknown): AdminUserErrorView {
  if (!error) {
    return { form: null, fields: {} }
  }

  if (!isApiError(error)) {
    return { form: UNEXPECTED_ADMIN_MESSAGE, fields: {} }
  }

  if (error.status === 400) {
    const fields = collectFieldErrors(error.errors, (normalized) =>
      normalized === 'roles' || normalized.startsWith('roles.') ? 'roles' : normalized,
    )

    if (Object.keys(fields).length > 0) {
      return { form: null, fields }
    }

    return { form: errorMessageFor(error).message, fields: {} }
  }

  if (error.status === 409) {
    if (error.type === 'urn:foodstore:error:duplicate-email') {
      return { form: DUPLICATE_EMAIL_MESSAGE, fields: {} }
    }

    if (error.type === 'urn:foodstore:error:last-admin') {
      return { form: LAST_ADMIN_MESSAGE, fields: {} }
    }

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
