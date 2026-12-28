import { X } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'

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
  info: 'border-border bg-surface text-ink',
  success: 'border-success-200 bg-success-50 text-success-800',
  error: 'border-danger-200 bg-danger-50 text-danger-800',
}

export function Toast({ toast, onDismiss, duration = DEFAULT_TOAST_DURATION }: ToastProps) {
  const onDismissRef = useRef(onDismiss)
  const remainingRef = useRef(duration)
  const startedAtRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pausedRef = useRef(false)

  onDismissRef.current = onDismiss

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startTimer = useCallback(() => {
    clearTimer()
    if (pausedRef.current) {
      return
    }
    startedAtRef.current = Date.now()
    timerRef.current = setTimeout(
      () => {
        timerRef.current = null
        onDismissRef.current(toast.id)
      },
      Math.max(0, remainingRef.current),
    )
  }, [clearTimer, toast.id])

  const pauseTimer = useCallback(() => {
    if (pausedRef.current) {
      return
    }
    pausedRef.current = true
    if (startedAtRef.current !== null) {
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current))
      startedAtRef.current = null
    }
    clearTimer()
  }, [clearTimer])

  const resumeTimer = useCallback(() => {
    if (!pausedRef.current) {
      return
    }
    pausedRef.current = false
    startTimer()
  }, [startTimer])

  useEffect(() => {
    remainingRef.current = duration
    pausedRef.current = false
    startTimer()

    return () => {
      clearTimer()
    }
  }, [toast.id, duration, startTimer, clearTimer])

  const isError = toast.variant === 'error'

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onFocus={pauseTimer}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          resumeTimer()
        }
      }}
      className={cn(
        'animate-toast-in flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg',
        variantClasses[toast.variant],
      )}
    >
      <span>{toast.message}</span>
      <button
        type="button"
        aria-label="Cerrar aviso"
        className="shrink-0 rounded p-0.5 text-current opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        onClick={() => onDismissRef.current(toast.id)}
      >
        <X className="size-4" aria-hidden="true" />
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
