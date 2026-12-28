import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import { DUPLICATE_EMAIL_MESSAGE, LAST_ADMIN_MESSAGE, mapAdminUserError } from './errors'

describe('mapAdminUserError', () => {
  it('maps 409 errors by stable error.type first', () => {
    const duplicate = new ApiError({
      type: 'urn:foodstore:error:duplicate-email',
      title: 'Conflict',
      status: 409,
      detail: 'Mensaje distinto del backend',
      errors: [],
    })
    const lastAdmin = new ApiError({
      type: 'urn:foodstore:error:last-admin',
      title: 'Conflict',
      status: 409,
      detail: 'Otro mensaje del backend',
      errors: [],
    })

    expect(mapAdminUserError(duplicate)).toEqual({ form: DUPLICATE_EMAIL_MESSAGE, fields: {} })
    expect(mapAdminUserError(lastAdmin)).toEqual({ form: LAST_ADMIN_MESSAGE, fields: {} })
  })

  it('falls back to detail matching for legacy 409 responses', () => {
    const duplicate = new ApiError({
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      status: 409,
      detail: 'Email already registered',
      errors: [],
    })
    const lastAdmin = new ApiError({
      type: 'urn:foodstore:error:conflict',
      title: 'Conflict',
      status: 409,
      detail: 'At least one active ADMIN must remain.',
      errors: [],
    })

    expect(mapAdminUserError(duplicate)).toEqual({ form: DUPLICATE_EMAIL_MESSAGE, fields: {} })
    expect(mapAdminUserError(lastAdmin)).toEqual({ form: LAST_ADMIN_MESSAGE, fields: {} })
  })
})
