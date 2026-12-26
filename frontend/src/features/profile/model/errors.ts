import { isApiError } from '@/shared/api'
import { normalizeFieldName } from '@/shared/lib'

export { normalizeFieldName }

export interface ProfileErrorView {
  form: string | null
  fields: Record<string, string>
}

export const EMAIL_TAKEN_MESSAGE = 'Ya existe una cuenta con ese email.'
export const UNEXPECTED_PROFILE_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

export function mapProfileError(error: unknown): ProfileErrorView {
  if (!error) {
    return { form: null, fields: {} }
  }

  if (!isApiError(error)) {
    return { form: UNEXPECTED_PROFILE_MESSAGE, fields: {} }
  }

  if (error.status === 409) {
    return { form: EMAIL_TAKEN_MESSAGE, fields: {} }
  }

  const fields: Record<string, string> = {}

  for (const { field, message } of error.errors) {
    fields[normalizeFieldName(field)] = message
  }

  if (Object.keys(fields).length > 0) {
    return { form: null, fields }
  }

  return { form: error.detail ?? error.title, fields: {} }
}
