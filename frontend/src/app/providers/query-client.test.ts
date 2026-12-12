import { describe, expect, it } from 'vitest'

import { createQueryClient } from '@/app/providers/query-client'
import { ApiError } from '@/shared/api/problems'

function apiErrorWith(status: number): ApiError {
  return new ApiError({ status, type: 'urn:test:error', title: 'Error de prueba' })
}

function retryPredicate() {
  const defaults = createQueryClient().getDefaultOptions()
  const retry = defaults.queries?.retry

  if (typeof retry !== 'function') {
    throw new Error('Se esperaba un predicado de retry en los defaults de queries')
  }

  return retry
}

describe('query client defaults', () => {
  it('retries a 500 at most twice', () => {
    const retry = retryPredicate()
    const serverError = apiErrorWith(500)

    expect(retry(0, serverError)).toBe(true)
    expect(retry(1, serverError)).toBe(true)
    expect(retry(2, serverError)).toBe(false)
  })

  it.each([400, 401, 404])('does not retry a %i', (status) => {
    const retry = retryPredicate()

    expect(retry(0, apiErrorWith(status))).toBe(false)
  })

  it('does not retry an error that is not an ApiError', () => {
    const retry = retryPredicate()

    expect(retry(0, new Error('boom'))).toBe(false)
  })

  it('does not retry mutations', () => {
    const defaults = createQueryClient().getDefaultOptions()

    expect(defaults.mutations?.retry).toBe(0)
  })
})
