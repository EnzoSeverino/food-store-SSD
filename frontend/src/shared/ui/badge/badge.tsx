import type { HTMLAttributes } from 'react'

import { cn } from '@/shared/lib/cn'

export type BadgeVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info' | 'accent'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-muted text-ink-muted border-border',
  brand: 'bg-brand-50 text-brand-700 border-brand-200',
  success: 'bg-success-50 text-success-800 border-success-200',
  warning: 'bg-warning-50 text-warning-800 border-warning-200',
  error: 'bg-danger-50 text-danger-800 border-danger-200',
  info: 'bg-info-50 text-info-800 border-info-200',
  accent: 'bg-accent-50 text-accent-800 border-accent-200',
}

export function Badge({ variant = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      {...rest}
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        variantClasses[variant],
        className,
      )}
    />
  )
}
