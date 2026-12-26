import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Select } from './select'

describe('Select', () => {
  it('binds label and renders options array', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Select
        label="Estado"
        defaultValue="todos"
        onChange={onChange}
        options={[
          { value: 'todos', label: 'Todos' },
          { value: 'pendiente', label: 'Pendiente' },
        ]}
      />,
    )

    const select = screen.getByLabelText('Estado')
    await user.selectOptions(select, 'pendiente')

    expect(select).toHaveValue('pendiente')
    expect(onChange).toHaveBeenCalled()
  })

  it('announces error with role=alert and aria-invalid', () => {
    render(
      <Select label="Categoría" error="Elegí una categoría" hint="Obligatorio">
        <option value="">Seleccionar</option>
      </Select>,
    )

    const select = screen.getByLabelText('Categoría')
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription(/Elegí una categoría/)
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí una categoría')
    expect(screen.getByText('Obligatorio')).toBeInTheDocument()
  })
})
