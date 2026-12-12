export function firstError(errors: readonly unknown[]): string | undefined {
  const first = errors[0]

  if (!first) {
    return undefined
  }

  if (typeof first === 'string') {
    return first
  }

  if (typeof first === 'object' && first !== null && 'message' in first) {
    return String((first as { message: unknown }).message)
  }

  return undefined
}
