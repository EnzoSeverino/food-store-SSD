import { describe, expect, it } from 'vitest'

import { formatPrice } from '@/shared/lib'

function normalizeSpaces(value: string): string {
  return value.replace(/\u00a0/g, ' ')
}

describe('formatPrice', () => {
  it('renders exactly two decimals with the ARS currency style', () => {
    expect(normalizeSpaces(formatPrice(0.3))).toBe('$ 0,30')
    expect(normalizeSpaces(formatPrice(12.5))).toBe('$ 12,50')
    expect(normalizeSpaces(formatPrice(1200))).toBe('$ 1.200,00')
  })
})
