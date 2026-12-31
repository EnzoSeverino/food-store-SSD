import { describe, expect, it } from 'vitest'

import { collectFieldErrors, firstError, normalizeFieldName } from './form-errors'

describe('normalizeFieldName', () => {
  it('strips known FastAPI location prefixes', () => {
    expect(normalizeFieldName('body.email')).toBe('email')
    expect(normalizeFieldName('query.desde')).toBe('desde')
    expect(normalizeFieldName('path.id')).toBe('id')
    expect(normalizeFieldName('header.authorization')).toBe('authorization')
    expect(normalizeFieldName('cookie.refresh_token')).toBe('refresh_token')
  })

  it('leaves unprefixed field names unchanged', () => {
    expect(normalizeFieldName('nombre')).toBe('nombre')
  })
})

describe('collectFieldErrors', () => {
  it('normalizes field prefixes into a lookup map', () => {
    expect(
      collectFieldErrors([
        { field: 'body.email', message: 'Email inválido' },
        { field: 'nombre', message: 'Obligatorio' },
      ]),
    ).toEqual({
      email: 'Email inválido',
      nombre: 'Obligatorio',
    })
  })

  it('supports mapping normalized keys', () => {
    expect(
      collectFieldErrors(
        [
          { field: 'body.roles.0', message: 'Rol inválido' },
          { field: 'body.email', message: 'Email inválido' },
        ],
        (normalized) =>
          normalized === 'roles' || normalized.startsWith('roles.') ? 'roles' : normalized,
      ),
    ).toEqual({
      roles: 'Rol inválido',
      email: 'Email inválido',
    })
  })
})

describe('firstError', () => {
  it('returns the first non-empty string error', () => {
    expect(firstError(['', undefined, 'Campo obligatorio', 'Otro'])).toBe('Campo obligatorio')
  })

  it('supports object errors with a message property', () => {
    expect(firstError([{ message: 'Inválido' }])).toBe('Inválido')
  })

  it('returns undefined when no valid error exists', () => {
    expect(firstError([])).toBeUndefined()
    expect(firstError([null, undefined, ''])).toBeUndefined()
  })
})
