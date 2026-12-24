import { errorMessageFor, isApiError, toApiError } from '@/shared/api'

export const UNEXPECTED_METRIC_ERROR = 'No pudimos cargar las métricas. Intentá de nuevo.'

export function mapMetricError(error: unknown): string {
  if (!error) {
    return UNEXPECTED_METRIC_ERROR
  }

  if (!isApiError(error)) {
    return UNEXPECTED_METRIC_ERROR
  }

  const apiError = toApiError(error)

  if (apiError.status === 400) {
    const fieldError = apiError.errors.find(({ message }) => Boolean(message))

    if (fieldError) {
      return fieldError.message
    }
  }

  return errorMessageFor(apiError).message
}
