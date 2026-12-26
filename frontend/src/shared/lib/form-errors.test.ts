import { describe, expect, it } from 'vitest'

import { firstError, normalizeFieldName } from './form-errors'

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
