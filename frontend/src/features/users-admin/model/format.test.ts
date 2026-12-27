import { describe, expect, it } from 'vitest'

import { ROLE_LABELS, ROLE_OPTIONS, formatRegistrationDate, sortRoles } from './format'

describe('users-admin format helpers', () => {
  it('formats a valid registration date and falls back to the raw value for invalid dates', () => {
    const formatted = formatRegistrationDate('2026-12-21T12:00:00Z')

    expect(formatted).not.toBe('2026-12-21T12:00:00Z')
    expect(formatted).not.toMatch(/Invalid/i)
    expect(formatRegistrationDate('not-a-date')).toBe('not-a-date')
  })

  it('exposes the four fixed roles in canonical order with labels', () => {
    expect(ROLE_OPTIONS).toEqual(['ADMIN', 'PEDIDOS', 'STOCK', 'CLIENT'])
    expect(ROLE_LABELS.ADMIN).toBe('Administrador')
    expect(ROLE_LABELS.PEDIDOS).toBe('Pedidos')
    expect(ROLE_LABELS.STOCK).toBe('Stock')
    expect(ROLE_LABELS.CLIENT).toBe('Cliente')
  })

  it('sorts roles in canonical order without mutating the input array', () => {
    const input = ['CLIENT', 'STOCK', 'ADMIN', 'PEDIDOS'] as const
    expect(sortRoles(input)).toEqual(['ADMIN', 'PEDIDOS', 'STOCK', 'CLIENT'])
    expect(input).toEqual(['CLIENT', 'STOCK', 'ADMIN', 'PEDIDOS'])
  })
})
