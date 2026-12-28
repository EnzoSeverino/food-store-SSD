import type { HTMLAttributes } from 'react'

import { cn } from '@/shared/lib/cn'

export type PageContainerSize = 'sm' | 'md' | 'lg' | 'xl'

export interface PageContainerProps extends HTMLAttributes<HTMLElement> {
  size?: PageContainerSize
  as?: 'section' | 'div' | 'main'
}

const sizeClasses: Record<PageContainerSize, string> = {
  sm: 'max-w-xl',
  md: 'max-w-3xl',
  lg: 'max-w-5xl',
  xl: 'max-w-7xl',
}

export function PageContainer({
  size = 'lg',
  as = 'section',
  className,
  ...rest
}: PageContainerProps) {
  const Component = as
  return (
    <Component
      {...rest}
      className={cn(
        'animate-view-in mx-auto w-full px-4 py-5 sm:px-6 sm:py-8',
        sizeClasses[size],
        className,
      )}
    />
  )
}
