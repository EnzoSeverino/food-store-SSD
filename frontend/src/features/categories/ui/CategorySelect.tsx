import type { ChangeEvent } from 'react'

import type { CategoryTreeNode } from '@/shared/api'
import { flattenCategoryOptions, type CategoryOption as CategorySelectOption } from '@/shared/lib'
import { Select } from '@/shared/ui'

export { flattenCategoryOptions }
export type { CategorySelectOption }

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

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const raw = event.target.value
    if (raw === '') {
      onChange(null)
      return
    }
    onChange(Number(raw))
  }

  return (
    <Select
      id={id ?? name}
      name={name}
      label={label}
      value={value === null ? '' : String(value)}
      onChange={handleChange}
      disabled={disabled}
      error={error}
    >
      <option value="">{includeEmptyOption ? emptyOptionLabel : placeholder}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </Select>
  )
}
