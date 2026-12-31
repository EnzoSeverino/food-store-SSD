const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

export const UNEXPECTED_OPERATION_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

export function normalizeFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) {
      return field.slice(prefix.length)
    }
  }

  return field
}

export function collectFieldErrors(
  errors: ReadonlyArray<{ field: string; message: string }>,
  mapKey?: (normalizedField: string) => string,
): Record<string, string> {
  const fields: Record<string, string> = {}

  for (const { field, message } of errors) {
    const normalized = normalizeFieldName(field)
    const key = mapKey ? mapKey(normalized) : normalized
    fields[key] = message
  }

  return fields
}

export function firstError(errors: readonly unknown[]): string | undefined {
  for (const entry of errors) {
    if (typeof entry === 'string' && entry.length > 0) {
      return entry
    }
    if (typeof entry === 'object' && entry !== null && 'message' in entry) {
      const message = String((entry as { message: unknown }).message)
      if (message.length > 0) {
        return message
      }
    }
  }

  return undefined
}
