import {
  errorMessageFor,
  toApiError,
  type ActualizarConfiguracionPayload,
} from '@/shared/api'
import { normalizeFieldName } from '@/shared/lib'

export interface ConfigErrorView {
  form: string | null
  fields: Record<string, string>
}

const ITEM_FIELD_PATTERN = /^items\.(\d+)\.(clave|valor)$/

export function mapConfigError(
  error: unknown,
  payload?: ActualizarConfiguracionPayload,
): ConfigErrorView {
  if (!error) {
    return { form: null, fields: {} }
  }

  const apiError = toApiError(error)
  const { message } = errorMessageFor(apiError)

  if (apiError.status !== 400) {
    return { form: message, fields: {} }
  }

  const fields: Record<string, string> = {}
  const formMessages: string[] = []

  for (const fieldError of apiError.errors) {
    const match = ITEM_FIELD_PATTERN.exec(normalizeFieldName(fieldError.field))

    if (!match) {
      continue
    }

    const index = Number(match[1])
    const kind = match[2]
    const clave = payload?.items[index]?.clave

    if (kind === 'valor' && clave) {
      fields[clave] = fieldError.message
    } else if (kind === 'clave' && clave) {
      formMessages.push(fieldError.message)
    } else {
      fields[fieldError.field] = fieldError.message
    }
  }

  if (formMessages.length > 0) {
    return { form: formMessages.join(' '), fields }
  }

  if (Object.keys(fields).length > 0) {
    return { form: null, fields }
  }

  return { form: message, fields: {} }
}
