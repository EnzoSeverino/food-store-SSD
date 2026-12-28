import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Select } from './select'

describe('Select', () => {
  it('binds label and selects an option from the options array', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onValueChange = vi.fn()
    render(
      <Select
        label="Estado"
        name="estado"
        defaultValue="todos"
        onChange={onChange}
        onValueChange={onValueChange}
        options={[
          { value: 'todos', label: 'Todos' },
          { value: 'pendiente', label: 'Pendiente' },
          { value: 'entregado', label: 'Entregado', disabled: true },
        ]}
      />,
    )

    const select = screen.getByLabelText('Estado')
    expect(select).toHaveRole('combobox')
    expect(select).toHaveAttribute('data-value', 'todos')

    await user.click(select)
    const listbox = await screen.findByRole('listbox')
    expect(within(listbox).getByRole('option', { name: 'Entregado' })).toHaveAttribute(
      'data-disabled',
      '',
    )
    await user.click(within(listbox).getByRole('option', { name: 'Pendiente' }))

    expect(select).toHaveAttribute('data-value', 'pendiente')
    expect(select).toHaveTextContent('Pendiente')
    expect(onValueChange).toHaveBeenCalledWith('pendiente')
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        target: expect.objectContaining({ value: 'pendiente', name: 'estado' }),
      }),
    )
  })

  it('supports <option> children including empty string values', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Select label="Categoría" defaultValue="1" onChange={onChange}>
        <option value="">Todas</option>
        <option value="1">Pizzas</option>
        <option value="2">Bebidas</option>
      </Select>,
    )

    const select = screen.getByLabelText('Categoría')
    expect(select).toHaveTextContent('Pizzas')

    await user.click(select)
    const listbox = await screen.findByRole('listbox')
    await user.click(within(listbox).getByRole('option', { name: 'Todas' }))

    expect(select).toHaveAttribute('data-value', '')
    expect(select).toHaveTextContent('Todas')
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        target: expect.objectContaining({ value: '' }),
      }),
    )
  })

  it('supports keyboard navigation with ArrowDown, Enter, and Escape', async () => {
    const user = userEvent.setup()
    const onValueChange = vi.fn()
    render(
      <Select
        label="Granularidad"
        defaultValue="dia"
        onValueChange={onValueChange}
        options={[
          { value: 'dia', label: 'Día' },
          { value: 'semana', label: 'Semana' },
          { value: 'mes', label: 'Mes' },
        ]}
      />,
    )

    const select = screen.getByLabelText('Granularidad')
    select.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('listbox')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onValueChange).toHaveBeenCalledWith('semana')
    expect(select).toHaveAttribute('data-value', 'semana')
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

  it('respects disabled state and explicit aria-label', () => {
    render(
      <Select label="Modo" aria-label="Modo de ajuste para Pizza" disabled defaultValue="inc">
        <option value="inc">Incremento</option>
        <option value="abs">Absoluto</option>
      </Select>,
    )

    const select = screen.getByRole('combobox', { name: 'Modo de ajuste para Pizza' })
    expect(select).toBeDisabled()
  })
})
