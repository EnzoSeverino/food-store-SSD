import { useEffect, useRef } from 'react'

import { cn } from '@/shared/lib/cn'

export type ToastVariant = 'info' | 'success' | 'error'

export interface ToastMessage {
  id: string
  message: string
  variant: ToastVariant
}

export interface ToastProps {
  toast: ToastMessage
  onDismiss: (id: string) => void
  duration?: number
}

export const DEFAULT_TOAST_DURATION = 5_000

const variantClasses: Record<ToastVariant, string> = {
  info: 'border-slate-300 bg-white text-slate-900',
  success: 'border-green-300 bg-green-50 text-green-900',
  error: 'border-red-300 bg-red-50 text-red-900',
}

export function Toast({ toast, onDismiss, duration = DEFAULT_TOAST_DURATION }: ToastProps) {
  const onDismissRef = useRef(onDismiss)

  onDismissRef.current = onDismiss

  useEffect(() => {
    const timer = setTimeout(() => {
      onDismissRef.current(toast.id)
    }, duration)

    return () => {
      clearTimeout(timer)
    }
  }, [toast.id, duration])

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg',
        variantClasses[toast.variant],
      )}
    >
      <span>{toast.message}</span>
      <button
        type="button"
        aria-label="Cerrar aviso"
        className="shrink-0 rounded text-current opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        onClick={() => onDismissRef.current(toast.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}

export interface ToasterProps {
  toasts: ToastMessage[]
  onDismiss: (id: string) => void
}

export function Toaster({ toasts, onDismiss }: ToasterProps) {
  if (toasts.length === 0) {
    return null
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto w-full max-w-sm">
          <Toast toast={toast} onDismiss={onDismiss} />
        </div>
      ))}
    </div>
  )
}
