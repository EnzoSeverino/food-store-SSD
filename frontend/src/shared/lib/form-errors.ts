const LOCATION_PREFIXES = ['body.', 'query.', 'path.', 'header.', 'cookie.'] as const

export function normalizeFieldName(field: string): string {
  for (const prefix of LOCATION_PREFIXES) {
    if (field.startsWith(prefix)) {
      return field.slice(prefix.length)
    }
  }

  return field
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
