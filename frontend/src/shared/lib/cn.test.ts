import { describe, expect, it } from 'vitest'

import { cn } from '@/shared/lib/cn'

describe('cn', () => {
  it('keeps the last conflicting Tailwind utility', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
  })

  it('ignores falsy values and joins the rest', () => {
    expect(cn('flex', false, undefined, 'gap-2')).toBe('flex gap-2')
  })

  it('drops the component class a consumer class overrides', () => {
    const classes = cn('bg-brand-600 text-white', 'bg-slate-100')

    expect(classes).not.toContain('bg-brand-600')
    expect(classes).toContain('bg-slate-100')
    expect(classes).toContain('text-white')
  })
})
