import { describe, expect, it } from 'vitest'

import { ApiError } from '@/shared/api'

import {
  ACCOUNT_DISABLED_MESSAGE,
  EMAIL_TAKEN_MESSAGE,
  GOOGLE_ACCOUNT_CONFLICT_MESSAGE,
  GOOGLE_AUTH_NOT_CONFIGURED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  INVALID_GOOGLE_TOKEN_MESSAGE,
  RATE_LIMIT_MESSAGE,
  mapAuthError,
  normalizeFieldName,
} from './errors'

function apiError(
  status: number,
  overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
) {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
    ...overrides,
  })
}

describe('normalizeFieldName', () => {
  it.each([
    ['body.email', 'email'],
    ['query.page', 'page'],
    ['password', 'password'],
  ])('strips the location prefix from %s', (field, expected) => {
    expect(normalizeFieldName(field)).toBe(expected)
  })
})

describe('mapAuthError', () => {
  it('returns an empty view when there is no error', () => {
    expect(mapAuthError(undefined)).toEqual({ form: null, fields: {} })
  })

  it('uses a single message for 401 without field details', () => {
    expect(
      mapAuthError(apiError(401, { errors: [{ field: 'body.email', message: 'x' }] })),
    ).toEqual({
      form: INVALID_CREDENTIALS_MESSAGE,
      fields: {},
    })
  })

  it('uses the deactivated-account message for 403', () => {
    expect(
      mapAuthError(
        apiError(403, {
          detail: 'Cuenta desactivada',
          errors: [{ field: 'body.email', message: 'x' }],
        }),
      ),
    ).toEqual({ form: ACCOUNT_DISABLED_MESSAGE, fields: {} })
    expect(ACCOUNT_DISABLED_MESSAGE).not.toBe(INVALID_CREDENTIALS_MESSAGE)
  })

  it('uses the conflict message for 409', () => {
    expect(mapAuthError(apiError(409))).toEqual({ form: EMAIL_TAKEN_MESSAGE, fields: {} })
  })

  it('uses the wait message for 429', () => {
    expect(mapAuthError(apiError(429))).toEqual({ form: RATE_LIMIT_MESSAGE, fields: {} })
  })

  it('maps normalized field errors', () => {
    const view = mapAuthError(
      apiError(400, {
        errors: [
          { field: 'body.email', message: 'Email inválido' },
          { field: 'body.password', message: 'Contraseña inválida' },
        ],
      }),
    )

    expect(view).toEqual({
      form: null,
      fields: { email: 'Email inválido', password: 'Contraseña inválida' },
    })
  })

  it('falls back to the problem detail', () => {
    expect(mapAuthError(apiError(500, { detail: 'Explotó' }))).toEqual({
      form: 'Explotó',
      fields: {},
    })
  })

  it.each([
    ['urn:foodstore:error:invalid-google-token', 401, INVALID_GOOGLE_TOKEN_MESSAGE],
    ['urn:foodstore:error:google-auth-not-configured', 503, GOOGLE_AUTH_NOT_CONFIGURED_MESSAGE],
    ['urn:foodstore:error:google-account-conflict', 409, GOOGLE_ACCOUNT_CONFLICT_MESSAGE],
  ])('maps Google error %s to Spanish copy', (type, status, expected) => {
    expect(mapAuthError(apiError(status, { type }))).toEqual({
      form: expected,
      fields: {},
    })
  })
})
