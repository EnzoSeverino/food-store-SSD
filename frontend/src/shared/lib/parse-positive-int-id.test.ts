import { describe, expect, it } from 'vitest'

import { parsePositiveIntId } from './parse-positive-int-id'

describe('parsePositiveIntId', () => {
  it('parses valid positive integer strings', () => {
    expect(parsePositiveIntId('1')).toBe(1)
    expect(parsePositiveIntId('42')).toBe(42)
  })

  it('rejects empty, zero, negative, decimal, non-numeric, or unsafe values', () => {
    expect(parsePositiveIntId(undefined)).toBeNull()
    expect(parsePositiveIntId('')).toBeNull()
    expect(parsePositiveIntId('0')).toBeNull()
    expect(parsePositiveIntId('-5')).toBeNull()
    expect(parsePositiveIntId('12.5')).toBeNull()
    expect(parsePositiveIntId('12abc')).toBeNull()
    expect(parsePositiveIntId('99999999999999999999999')).toBeNull()
  })
})
