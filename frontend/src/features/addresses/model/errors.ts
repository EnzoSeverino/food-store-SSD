import { isApiError } from '@/shared/api'
import { collectFieldErrors, UNEXPECTED_OPERATION_MESSAGE } from '@/shared/lib'

export interface AddressErrorView {
  form: string | null
  fields: Record<string, string>
}

export function mapAddressError(error: unknown): AddressErrorView {
  if (!error) return { form: null, fields: {} }
  if (!isApiError(error)) return { form: UNEXPECTED_OPERATION_MESSAGE, fields: {} }

  const fields = collectFieldErrors(error.errors)
  if (Object.keys(fields).length > 0) return { form: null, fields }
  return { form: error.detail ?? error.title, fields: {} }
}
