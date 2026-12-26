import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'

import { cn } from '@/shared/lib/cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: string
  endAdornment?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, endAdornment, id, className, ...rest },
  ref,
) {
  const generatedId = useId()
  const inputId = id ?? `field-${generatedId}`
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`

  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter((value) => value !== null).join(' ') ||
    undefined

  const inputElement = (
    <input
      {...rest}
      ref={ref}
      id={inputId}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={cn(
        'h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60',
        error ? 'border-danger-600' : 'border-border-strong',
        endAdornment ? 'pr-10' : undefined,
        className,
      )}
    />
  )

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      {endAdornment ? (
        <div className="relative">
          {inputElement}
          <div className="absolute inset-y-0 right-1.5 flex items-center">{endAdornment}</div>
        </div>
      ) : (
        inputElement
      )}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-danger-700">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-ink-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  )
})
