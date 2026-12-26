import type { HTMLAttributes } from 'react'

import { cn } from '@/shared/lib/cn'

export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  padding?: CardPadding
  as?: 'div' | 'section' | 'article'
}

const paddingClasses: Record<CardPadding, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
}

export function Card({ padding = 'md', as = 'div', className, ...rest }: CardProps) {
  const Component = as
  return (
    <Component
      {...rest}
      className={cn(
        'rounded-xl border border-border bg-surface shadow-xs',
        paddingClasses[padding],
        className,
      )}
    />
  )
}
