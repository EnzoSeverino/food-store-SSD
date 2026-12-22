import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import {
  DUPLICATE_EMAIL_MESSAGE,
  LAST_ADMIN_MESSAGE,
  UNEXPECTED_ADMIN_MESSAGE,
  mapAdminUserError,
  normalizeAdminFieldName,
} from './errors'

function apiError(status: number, overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {}) {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
    ...overrides,
  })
}

describe('normalizeAdminFieldName', () => {
  it.each([
    ['body.nombre', 'nombre'],
    ['body.roles.0', 'roles.0'],
    ['query.limit', 'limit'],
    ['roles', 'roles'],
  ])('strips the location prefix from %s', (field, expected) => {
    expect(normalizeAdminFieldName(field)).toBe(expected)
  })
})

describe('mapAdminUserError', () => {
  it('returns an empty view without an error', () => {
    expect(mapAdminUserError(undefined)).toEqual({ form: null, fields: {} })
  })

  it('maps unknown errors to the generic admin message', () => {
    expect(mapAdminUserError(new Error('boom'))).toEqual({
      form: UNEXPECTED_ADMIN_MESSAGE,
      fields: {},
    })
  })

  it('normalizes 400 field errors and collapses roles paths to the roles field', () => {
    const view = mapAdminUserError(
      apiError(400, {
        errors: [
          { field: 'body.nombre', message: 'Nombre inválido' },
          { field: 'body.roles.1', message: 'Rol inválido' },
        ],
      }),
    )

    expect(view).toEqual({
      form: null,
      fields: { nombre: 'Nombre inválido', roles: 'Rol inválido' },
    })
  })

  it('maps duplicate email conflicts to a friendly message', () => {
    expect(
      mapAdminUserError(apiError(409, { detail: 'Email already registered' })),
    ).toEqual({ form: DUPLICATE_EMAIL_MESSAGE, fields: {} })
  })

  it('maps last active administrator conflicts to a friendly message', () => {
    expect(
      mapAdminUserError(
        apiError(409, { detail: 'At least one active ADMIN must remain.' }),
      ),
    ).toEqual({ form: LAST_ADMIN_MESSAGE, fields: {} })
  })

  it('falls back to the shared error message for other conflicts and statuses', () => {
    expect(mapAdminUserError(apiError(409, { detail: 'Other conflict' }))).toEqual({
      form: 'Other conflict',
      fields: {},
    })
    expect(mapAdminUserError(apiError(403))).toEqual({
      form: 'No tenés permisos para esta acción',
      fields: {},
    })
    expect(mapAdminUserError(apiError(500))).toEqual({
      form: 'Error interno, intentá de nuevo más tarde',
      fields: {},
    })
  })
})
