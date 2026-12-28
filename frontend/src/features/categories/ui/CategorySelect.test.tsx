import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { CategorySelect } from './CategorySelect'

const tree = [
  {
    id: 1,
    nombre: 'Bebidas',
    padre_id: null,
    subcategories: [
      { id: 2, nombre: 'Gaseosas', padre_id: 1, subcategories: [] },
      {
        id: 3,
        nombre: 'Aguas',
        padre_id: 1,
        subcategories: [{ id: 4, nombre: 'Con gas', padre_id: 3, subcategories: [] }],
      },
    ],
  },
  { id: 5, nombre: 'Comidas', padre_id: null, subcategories: [] },
]

describe('CategorySelect', () => {
  it('renders nested options and reports selected category id', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    function ControlledSelect() {
      const [value, setValue] = useState<number | null>(null)
      return (
        <CategorySelect
          label="Categoría padre"
          value={value}
          onChange={(next) => {
            setValue(next)
            onChange(next)
          }}
          categories={tree}
        />
      )
    }

    render(<ControlledSelect />)

    const select = screen.getByLabelText('Categoría padre')
    expect(select).toBeInTheDocument()
    // open listbox to verify nested options exist (indented label contains the name)
    await user.click(select)
    const listbox = await screen.findByRole('listbox')
    expect(within(listbox).getByRole('option', { name: 'Bebidas' })).toBeInTheDocument()
    expect(within(listbox).getByRole('option', { name: /Gaseosas/ })).toBeInTheDocument()
    expect(within(listbox).getByRole('option', { name: /Con gas/ })).toBeInTheDocument()
    await user.click(within(listbox).getByRole('option', { name: /Gaseosas/ }))
    expect(onChange).toHaveBeenCalledWith(2)

    await chooseSelectOption(user, select, 'Sin categoría padre (raíz)')
    expect(onChange).toHaveBeenCalledWith(null)
  })
})
