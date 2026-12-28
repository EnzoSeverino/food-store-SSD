import { forwardRef, useId, type InputHTMLAttributes } from 'react'

import { cn } from '@/shared/lib/cn'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string
  description?: string
  error?: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, error, id, className, ...rest },
  ref,
) {
  const generatedId = useId()
  const inputId = id ?? `checkbox-${generatedId}`
  const descriptionId = `${inputId}-desc`
  const errorId = `${inputId}-error`

  const describedBy =
    [description ? descriptionId : null, error ? errorId : null]
      .filter((value) => value !== null)
      .join(' ') || undefined

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-2.5">
        <input
          {...rest}
          ref={ref}
          id={inputId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'mt-0.5 size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60',
            error ? 'border-danger-600' : '',
            className,
          )}
        />
        <div className="flex flex-col">
          <label htmlFor={inputId} className="cursor-pointer text-sm font-medium text-ink">
            {label}
          </label>
          {description ? (
            <p id={descriptionId} className="text-xs text-ink-subtle">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-danger-700">
          {error}
        </p>
      ) : null}
    </div>
  )
})
