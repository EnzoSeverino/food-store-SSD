import { isApiError } from '@/shared/api'

export interface AuthErrorView {
  form: string | null
  fields: Record<string, string>
}

export const INVALID_CREDENTIALS_MESSAGE = 'Email o contraseña incorrectos.'
export const ACCOUNT_DISABLED_MESSAGE = 'Cuenta desactivada. Contactá a un administrador.'
export const EMAIL_TAKEN_MESSAGE = 'Ya existe una cuenta con ese email.'
export const RATE_LIMIT_MESSAGE = 'Demasiados intentos. Esperá unos minutos y volvé a intentar.'
export const UNEXPECTED_AUTH_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

export function normalizeFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) {
      return field.slice(prefix.length)
    }
  }

  return field
}

export function mapAuthError(error: unknown): AuthErrorView {
  if (!error) {
    return { form: null, fields: {} }
  }

  if (!isApiError(error)) {
    return { form: UNEXPECTED_AUTH_MESSAGE, fields: {} }
  }

  if (error.status === 401) {
    // Never reveal whether the email exists.
    return { form: INVALID_CREDENTIALS_MESSAGE, fields: {} }
  }

  if (error.status === 403) {
    return { form: ACCOUNT_DISABLED_MESSAGE, fields: {} }
  }

  if (error.status === 409) {
    return { form: EMAIL_TAKEN_MESSAGE, fields: {} }
  }

  if (error.status === 429) {
    return { form: RATE_LIMIT_MESSAGE, fields: {} }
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
