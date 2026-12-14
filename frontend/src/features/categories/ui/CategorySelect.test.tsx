import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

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

    render(
      <CategorySelect
        label="Categoría padre"
        value={null}
        onChange={onChange}
        categories={tree}
      />,
    )

    const select = screen.getByLabelText('Categoría padre')
    expect(select).toBeInTheDocument()
    // nested options exist (indented label contains the name)
    expect(screen.getByRole('option', { name: 'Bebidas' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Gaseosas/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Con gas/ })).toBeInTheDocument()

    await user.selectOptions(select, '2')
    expect(onChange).toHaveBeenCalledWith(2)

    await user.selectOptions(select, '')
    expect(onChange).toHaveBeenCalledWith(null)
  })
})
