import { describe, expect, it } from 'vitest'

import { formatPrice } from '@/shared/lib'

import {
  GRANULARIDAD_LABELS,
  GRANULARIDAD_OPTIONS,
  defaultDateRange,
  formatMetricCount,
  formatMetricDate,
  formatMetricMoney,
  isValidMetricRange,
} from './format'

const normalizeSpaces = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

describe('defaultDateRange', () => {
  it('returns the last 30 inclusive UTC calendar days', () => {
    expect(defaultDateRange(new Date('2026-12-24T15:30:00Z'))).toEqual({
      desde: '2026-11-25',
      hasta: '2026-12-24',
    })
  })

  it('uses the UTC calendar day even when the local time is on another day', () => {
    expect(defaultDateRange(new Date('2026-12-24T23:30:00-03:00'))).toEqual({
      desde: '2026-11-26',
      hasta: '2026-12-25',
    })
  })

  it('crosses year boundaries', () => {
    expect(defaultDateRange(new Date('2026-01-15T00:00:00Z'))).toEqual({
      desde: '2025-12-17',
      hasta: '2026-01-15',
    })
  })
})

describe('isValidMetricRange', () => {
  it('accepts missing or equal bounds', () => {
    expect(isValidMetricRange(undefined, '2026-01-31')).toBe(true)
    expect(isValidMetricRange('2026-01-01', undefined)).toBe(true)
    expect(isValidMetricRange('', '2026-01-31')).toBe(true)
    expect(isValidMetricRange('2026-01-15', '2026-01-15')).toBe(true)
  })

  it('compares both bounds when present', () => {
    expect(isValidMetricRange('2026-01-01', '2026-01-31')).toBe(true)
    expect(isValidMetricRange('2026-02-01', '2026-01-31')).toBe(false)
  })
})

describe('format helpers', () => {
  it('formats ISO metric dates as day/month/year without timezone shifts', () => {
    expect(formatMetricDate('2026-01-05')).toBe('05/01/2026')
    expect(formatMetricDate('2025-12-29')).toBe('29/12/2025')
  })

  it('returns unparseable dates unchanged', () => {
    expect(formatMetricDate('not-a-date')).toBe('not-a-date')
    expect(formatMetricDate('2026-1-5')).toBe('2026-1-5')
  })

  it('formats money through the shared ARS formatter', () => {
    expect(formatMetricMoney(1234.5)).toBe(formatPrice(1234.5))
    expect(normalizeSpaces(formatMetricMoney(12.5))).toBe('$ 12,50')
  })

  it('formats counts with the es-AR grouping', () => {
    expect(formatMetricCount(0)).toBe('0')
    expect(formatMetricCount(7)).toBe('7')
    expect(formatMetricCount(1234)).toBe('1.234')
  })

  it('exposes the granularity options with Spanish labels', () => {
    expect(GRANULARIDAD_OPTIONS).toEqual(['dia', 'semana', 'mes'])
    expect(GRANULARIDAD_LABELS).toEqual({ dia: 'Día', semana: 'Semana', mes: 'Mes' })
  })
})
