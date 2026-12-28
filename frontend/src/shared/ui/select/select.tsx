import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useId,
  useMemo,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

import { cn } from '@/shared/lib/cn'

const EMPTY_OPTION_VALUE = '__foodstore_select_empty__'

function toRadixValue(value: string): string {
  return value === '' ? EMPTY_OPTION_VALUE : value
}

function fromRadixValue(value: string): string {
  return value === EMPTY_OPTION_VALUE ? '' : value
}

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps {
  label: string
  error?: string
  hint?: string
  options?: readonly SelectOption[]
  id?: string
  name?: string
  value?: string | number | readonly string[]
  defaultValue?: string | number | readonly string[]
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void
  onValueChange?: (value: string) => void
  disabled?: boolean
  required?: boolean
  placeholder?: string
  className?: string
  'aria-label'?: string
  children?: ReactNode
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('')
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children)
  }
  return ''
}

function extractOptionsFromChildren(children: ReactNode): SelectOption[] {
  const extracted: SelectOption[] = []

  const visit = (nodes: ReactNode) => {
    for (const child of Children.toArray(nodes)) {
      if (!isValidElement(child)) {
        continue
      }
      if (child.type === Fragment) {
        const fragment = child as ReactElement<{ children?: ReactNode }>
        visit(fragment.props.children)
        continue
      }
      if (child.type === 'option') {
        const option = child as ReactElement<{
          value?: string | number
          disabled?: boolean
          children?: ReactNode
        }>
        const label = extractText(option.props.children)
        const rawValue = option.props.value !== undefined ? String(option.props.value) : label
        extracted.push({
          value: rawValue,
          label,
          disabled: option.props.disabled,
        })
      }
    }
  }

  visit(children)
  return extracted
}

function normalizeSelectValue(value: string | number | readonly string[] | undefined): string {
  if (value === undefined) {
    return ''
  }
  if (Array.isArray(value)) {
    return String(value[0] ?? '')
  }
  return String(value)
}

export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    label,
    error,
    hint,
    options,
    id,
    name,
    value,
    defaultValue,
    onChange,
    onValueChange,
    disabled = false,
    required,
    placeholder,
    className,
    'aria-label': ariaLabel,
    children,
  },
  ref,
) {
  const generatedId = useId()
  const selectId = id ?? `select-${generatedId}`
  const labelId = `${selectId}-label`
  const errorId = `${selectId}-error`
  const hintId = `${selectId}-hint`

  const resolvedOptions = useMemo<readonly SelectOption[]>(
    () => (options ? options : extractOptionsFromChildren(children)),
    [options, children],
  )

  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) {
      return normalizeSelectValue(defaultValue)
    }
    if (placeholder !== undefined) {
      return ''
    }
    return resolvedOptions[0]?.value ?? ''
  })

  const currentValue = isControlled ? normalizeSelectValue(value) : internalValue
  const hasMatchingOption = resolvedOptions.some((option) => option.value === currentValue)
  const radixValue = hasMatchingOption ? toRadixValue(currentValue) : undefined

  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter((item) => item !== null).join(' ') ||
    undefined

  function handleValueChange(nextRadixValue: string) {
    const nextValue = fromRadixValue(nextRadixValue)
    if (!isControlled) {
      setInternalValue(nextValue)
    }
    onValueChange?.(nextValue)
    onChange?.({
      target: { value: nextValue, name: name ?? '' },
      currentTarget: { value: nextValue, name: name ?? '' },
    } as ChangeEvent<HTMLSelectElement>)
  }

  return (
    <div className="flex flex-col gap-1">
      <label id={labelId} htmlFor={selectId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <SelectPrimitive.Root
        value={radixValue}
        onValueChange={handleValueChange}
        disabled={disabled}
        required={required}
        name={name}
      >
        <SelectPrimitive.Trigger
          ref={ref}
          id={selectId}
          data-value={currentValue}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabel ? undefined : labelId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'group flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 text-left text-sm text-ink transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-60 data-[placeholder]:text-ink-subtle',
            error ? 'border-danger-600' : 'border-border-strong hover:border-ink-subtle',
            className,
          )}
        >
          <span className="truncate">
            <SelectPrimitive.Value placeholder={placeholder} />
          </span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown
              className="size-4 shrink-0 text-ink-subtle transition-transform duration-150 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className="animate-popover-in z-[60] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-border bg-surface p-1 text-ink shadow-lg"
          >
            <SelectPrimitive.Viewport className="max-h-68 overflow-y-auto p-0.5">
              {resolvedOptions.map((option) => (
                <SelectPrimitive.Item
                  key={option.value === '' ? EMPTY_OPTION_VALUE : option.value}
                  value={toRadixValue(option.value)}
                  disabled={option.disabled}
                  className="relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-2 pr-8 pl-3 text-sm text-ink outline-none select-none transition-colors duration-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-brand-50 data-[highlighted]:text-brand-800 data-[state=checked]:font-medium data-[state=checked]:text-brand-700"
                >
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-2.5 inline-flex items-center">
                    <Check className="size-4 text-brand-600" aria-hidden="true" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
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
