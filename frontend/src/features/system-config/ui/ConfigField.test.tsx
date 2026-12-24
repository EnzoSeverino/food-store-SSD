import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ConfiguracionItem } from '@/shared/api'

import { ConfigField } from './ConfigField'

const COSTO: ConfiguracionItem = {
  clave: 'costo_envio',
  valor: '50.00',
  tipo: 'decimal',
  actualizado_por_id: null,
  actualizado_por: null,
  actualizado_en: null,
}

const ZONA: ConfiguracionItem = {
  clave: 'zona_entrega',
  valor: 'Rosario',
  tipo: 'texto',
  actualizado_por_id: 7,
  actualizado_por: 'Ada Lovelace',
  actualizado_en: '2026-12-24T12:30:00Z',
}

describe('ConfigField', () => {
  it('renders a labeled decimal input with hint and audit line', () => {
    render(<ConfigField item={COSTO} value="50.00" onChange={vi.fn()} />)

    const input = screen.getByLabelText('Costo de envío')
    const hint = screen.getByText('Costo que se suma al total de cada pedido.')

    expect(input).toHaveAttribute('type', 'number')
    expect(input).toHaveAttribute('step', '0.01')
    expect(input).toHaveAttribute('inputmode', 'decimal')
    expect(input).toHaveValue(50)
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(hint.id)
    expect(screen.getByText('Valor guardado: 50.00')).toBeInTheDocument()
    expect(screen.getByText('Sin actualizaciones')).toBeInTheDocument()
  })

  it('renders a text input with the audit actor and timestamp', () => {
    render(<ConfigField item={ZONA} value="Rosario" onChange={vi.fn()} />)

    const input = screen.getByLabelText('Zona de entrega')

    expect(input).toHaveAttribute('type', 'text')
    expect(input).not.toHaveAttribute('step')
    expect(input).toHaveValue('Rosario')
    expect(screen.getByText('Valor guardado: Rosario')).toBeInTheDocument()
    expect(screen.getByText(/^Ada Lovelace · /)).toBeInTheDocument()
    expect(screen.queryByText('Sin actualizaciones')).not.toBeInTheDocument()
  })

  it('wires the error message through aria-describedby and aria-invalid', () => {
    render(
      <ConfigField
        item={COSTO}
        value="-1"
        error="Ingresá un número válido."
        onChange={vi.fn()}
      />,
    )

    const input = screen.getByLabelText('Costo de envío')
    const error = screen.getByText('Ingresá un número válido.')
    const hint = screen.getByText('Costo que se suma al total de cada pedido.')
    const describedBy = input.getAttribute('aria-describedby')?.split(' ') ?? []

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(describedBy).toContain(error.id)
    expect(describedBy).toContain(hint.id)
  })

  it('reports typed values through onChange', () => {
    const onChange = vi.fn()
    render(<ConfigField item={COSTO} value="50.00" onChange={onChange} />)

    fireEvent.change(screen.getByLabelText('Costo de envío'), { target: { value: '75' } })

    expect(onChange).toHaveBeenCalledWith('75')
  })
})
