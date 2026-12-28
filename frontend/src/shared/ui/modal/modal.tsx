import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/shared/lib'

import { useDialogFocusTrap } from '../lib/use-dialog-focus-trap'

const MODAL_SIZES = {
  md: 'max-w-md',
  lg: 'max-w-2xl',
} as const

export type ModalSize = keyof typeof MODAL_SIZES

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  size?: ModalSize
}

export function Modal({ isOpen, onClose, title, children, size = 'md' }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useDialogFocusTrap({ isOpen, containerRef: dialogRef, onClose })

  if (!isOpen) {
    return null
  }

  return createPortal(
    <div
      data-modal-backdrop=""
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-3 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'animate-modal-in max-h-[90vh] w-full overflow-y-auto rounded-xl border border-border bg-surface p-4 text-ink shadow-xl outline-none sm:p-6',
          MODAL_SIZES[size],
        )}
      >
        <h2 id={titleId} className="font-display text-lg font-semibold text-ink">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
