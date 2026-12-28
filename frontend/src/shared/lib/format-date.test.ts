import { describe, expect, it } from 'vitest'

import { formatDate, formatDateTime } from './format-date'

describe('formatDateTime', () => {
  it('returns the original string for invalid dates', () => {
    expect(formatDateTime('not-a-date')).toBe('not-a-date')
  })

  it('formats a valid ISO timestamp with es-AR short date and time', () => {
    const raw = '2026-12-21T15:30:00Z'
    const expected = new Date(raw).toLocaleString('es-AR', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
    expect(formatDateTime(raw)).toBe(expected)
  })
})

describe('formatDate', () => {
  it('returns the original string for invalid dates', () => {
    expect(formatDate('invalid')).toBe('invalid')
  })

  it('formats a valid ISO date with es-AR short date', () => {
    const raw = '2026-12-21T15:30:00Z'
    const expected = new Date(raw).toLocaleDateString('es-AR', { dateStyle: 'short' })
    expect(formatDate(raw)).toBe(expected)
  })
})
