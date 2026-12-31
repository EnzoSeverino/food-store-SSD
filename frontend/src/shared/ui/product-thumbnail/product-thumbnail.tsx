import { UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/shared/lib'

export interface ProductThumbnailProps {
  src: string
  name: string
  className?: string
}

export function ProductThumbnail({ src, name, className }: ProductThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const trimmed = src.trim()
  const showImage = Boolean(trimmed) && failedSrc !== trimmed

  return (
    <div
      className={cn(
        'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted text-ink-subtle',
        className,
      )}
    >
      {showImage ? (
        <img
          src={trimmed}
          alt={name}
          className="size-full object-cover"
          onError={() => setFailedSrc(trimmed)}
        />
      ) : (
        <UtensilsCrossed className="size-4" aria-hidden="true" />
      )}
    </div>
  )
}
