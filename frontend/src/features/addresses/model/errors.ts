import { isApiError } from '@/shared/api'

export interface AddressErrorView {
  form: string | null
  fields: Record<string, string>
}

const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

function normalizeFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) return field.slice(prefix.length)
  }
  return field
}

export function mapAddressError(error: unknown): AddressErrorView {
  if (!error) return { form: null, fields: {} }
  if (!isApiError(error)) return { form: 'No pudimos completar la operación. Intentá de nuevo.', fields: {} }

  const fields: Record<string, string> = {}
  for (const { field, message } of error.errors) {
    fields[normalizeFieldName(field)] = message
  }
  if (Object.keys(fields).length > 0) return { form: null, fields }
  return { form: error.detail ?? error.title, fields: {} }
}
