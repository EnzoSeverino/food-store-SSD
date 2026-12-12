import { describe, expect, it } from 'vitest'

import { HomePage } from '@/pages/home'
import { cn } from '@/shared/lib/cn'

describe('FSD public APIs', () => {
  it('resolves the home page slice through its index', () => {
    expect(typeof HomePage).toBe('function')
  })

  it('resolves the shared cn helper through the alias', () => {
    expect(cn('p-2')).toBe('p-2')
  })
})
