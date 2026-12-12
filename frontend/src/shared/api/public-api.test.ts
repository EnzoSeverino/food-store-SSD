import { describe, expect, it } from 'vitest'

import { ApiError, api, isApiError, setUnauthorizedHandler, toApiError } from '@/shared/api'

describe('shared/api public entry point', () => {
  it('exposes the client singleton and the error helpers a consumer needs', () => {
    expect(typeof api.get).toBe('function')
    expect(typeof toApiError).toBe('function')
    expect(typeof isApiError).toBe('function')
    expect(typeof setUnauthorizedHandler).toBe('function')
    expect(new ApiError({ status: 400, type: 'urn:test', title: 'Error' })).toBeInstanceOf(Error)
  })
})
