import { describe, expect, it } from 'vitest'

import {
  buttonSizeClasses,
  buttonVariantClasses,
  buttonVariants,
  type ButtonSize,
  type ButtonVariant,
} from '@/shared/ui/button'

const signature: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600',
  secondary: 'border border-border-strong',
  ghost: 'bg-transparent',
  danger: 'bg-danger-600',
}

describe('buttonVariants', () => {
  it.each(Object.keys(signature) as ButtonVariant[])(
    'returns literal classes for the %s variant',
    (variant) => {
      const classes = buttonVariants(variant)

      expect(classes).toContain(signature[variant])
      expect(classes).toContain('focus-visible:ring-2')
    },
  )

  it.each(Object.keys(buttonSizeClasses) as ButtonSize[])('returns the %s size', (size) => {
    expect(buttonVariants('primary', size)).toContain(buttonSizeClasses[size])
  })

  it('never builds a class at runtime', () => {
    const allClasses = [
      ...Object.values(buttonVariantClasses),
      ...Object.values(buttonSizeClasses),
    ].join(' ')

    expect(allClasses).not.toContain('bg-fuchsia-700')
    expect(allClasses).not.toMatch(/\$\{/)
  })

  it('starts every variant with the shared base', () => {
    for (const variant of Object.keys(signature) as ButtonVariant[]) {
      expect(buttonVariants(variant)).toContain('inline-flex items-center justify-center')
    }
  })
})
