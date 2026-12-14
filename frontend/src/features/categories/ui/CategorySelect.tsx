import type { ChangeEvent } from 'react'

import type { CategoryTreeNode } from '@/shared/api'

export interface CategorySelectOption {
  id: number
  label: string
  depth: number
}

export function flattenCategoryOptions(
  nodes: CategoryTreeNode[],
  depth = 0,
  acc: CategorySelectOption[] = [],
): CategorySelectOption[] {
  for (const node of nodes) {
    const prefix = depth > 0 ? `${'\u00A0\u00A0'.repeat(depth)}${'— '.repeat(1)}` : ''
    acc.push({ id: node.id, label: `${prefix}${node.nombre}`, depth })
    if (node.subcategories.length > 0) {
      flattenCategoryOptions(node.subcategories, depth + 1, acc)
    }
  }
  return acc
}

export interface CategorySelectProps {
  id?: string
  name?: string
  label: string
  value: number | null
  onChange: (value: number | null) => void
  categories: CategoryTreeNode[]
  placeholder?: string
  disabled?: boolean
  error?: string
  includeEmptyOption?: boolean
  emptyOptionLabel?: string
}

export function CategorySelect({
  id,
  name,
  label,
  value,
  onChange,
  categories,
  placeholder = 'Seleccionar categoría',
  disabled = false,
  error,
  includeEmptyOption = true,
  emptyOptionLabel = 'Sin categoría padre (raíz)',
}: CategorySelectProps) {
  const options = flattenCategoryOptions(categories)
  const selectId = id ?? name ?? 'category-select'
  const errorId = `${selectId}-error`

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const raw = event.target.value
    if (raw === '') {
      onChange(null)
      return
    }
    onChange(Number(raw))
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-sm font-medium text-slate-800">
        {label}
      </label>
      <select
        id={selectId}
        name={name}
        value={value === null ? '' : String(value)}
        onChange={handleChange}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={[
          'h-10 rounded-lg border bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          error ? 'border-red-500' : 'border-slate-300',
          disabled ? 'opacity-60' : '',
        ].join(' ')}
      >
        {includeEmptyOption ? <option value="">{emptyOptionLabel}</option> : <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={errorId} className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  )
}
