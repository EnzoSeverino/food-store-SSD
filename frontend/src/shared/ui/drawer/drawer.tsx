import { X } from 'lucide-react'
import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/shared/lib/cn'

import { useDialogFocusTrap } from '../lib/use-dialog-focus-trap'

export type DrawerSide = 'right' | 'left'

export interface DrawerProps {
  isOpen: boolean
  onClose: () => void
  title: string
  ariaLabel?: string
  closeLabel?: string
  side?: DrawerSide
  children: ReactNode
}

export function Drawer({
  isOpen,
  onClose,
  title,
  ariaLabel,
  closeLabel = 'Cerrar',
  side = 'right',
  children,
}: DrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  const titleId = useId()

  useDialogFocusTrap({ isOpen, containerRef: panelRef, onClose })

  if (!isOpen) {
    return null
  }

  return createPortal(
    <div
      className={cn('fixed inset-0 z-40 flex', side === 'right' ? 'justify-end' : 'justify-start')}
    >
      <div
        data-drawer-backdrop=""
        aria-hidden="true"
        className="animate-fade-in absolute inset-0 bg-ink/50"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex h-full w-full max-w-md flex-col bg-surface p-4 text-ink shadow-xl outline-none',
          side === 'right'
            ? 'animate-drawer-right border-l border-border'
            : 'animate-drawer-left border-r border-border',
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-display text-lg font-semibold text-ink">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>,
    document.body,
  )
}
