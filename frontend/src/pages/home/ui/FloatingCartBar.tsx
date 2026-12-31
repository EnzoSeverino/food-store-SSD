import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { cn, formatPrice } from '@/shared/lib'

function floatingCartBottomClass(activeToastCount: number): string {
  if (activeToastCount >= 3) {
    return 'bottom-56'
  }
  if (activeToastCount === 2) {
    return 'bottom-40'
  }
  if (activeToastCount === 1) {
    return 'bottom-24'
  }
  return 'bottom-6'
}

export interface FloatingCartBarProps {
  itemCount: number
  total: number
  activeToastCount: number
}

export function FloatingCartBar({ itemCount, total, activeToastCount }: FloatingCartBarProps) {
  if (itemCount <= 0) {
    return null
  }

  const cartSummaryLabel =
    itemCount === 1 ? '1 producto en carrito' : `${itemCount} productos en carrito`

  return (
    <div
      className={cn(
        'fixed right-4 z-30 transition-[bottom] duration-200 sm:right-8',
        floatingCartBottomClass(activeToastCount),
      )}
    >
      <Link
        to="/carrito"
        className="inline-flex items-center gap-4 rounded-full border border-border bg-surface px-5 py-3 text-sm font-semibold text-ink shadow-lg transition-colors hover:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:gap-6 sm:px-6 sm:py-3.5"
      >
        <span className="tabular-nums">
          {cartSummaryLabel} — {formatPrice(total)}
        </span>
        <span className="inline-flex items-center gap-1 text-brand-600">
          Ver pedido
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </Link>
    </div>
  )
}
