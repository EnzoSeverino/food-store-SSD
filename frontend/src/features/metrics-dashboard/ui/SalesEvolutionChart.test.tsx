import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatPrice } from '@/shared/lib'

import { SalesEvolutionChart } from './SalesEvolutionChart'

const normalizeSpaces = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

const puntos = [
  { periodo: '2025-12-29', monto_total: 150, cantidad_pedidos: 2 },
  { periodo: '2026-01-05', monto_total: 70.5, cantidad_pedidos: 1 },
]

describe('SalesEvolutionChart', () => {
  it('exposes every period amount and order count in an accessible table', () => {
    render(<SalesEvolutionChart puntos={puntos} />)

    expect(
      screen.getByRole('heading', { name: 'Evolución de ventas' }),
    ).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Ventas por período' })
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)

    const firstRow = within(rows[1])
    expect(firstRow.getByText('29/12/2025').closest('time')).toHaveAttribute(
      'dateTime',
      '2025-12-29',
    )
    expect(firstRow.getByText(normalizeSpaces(formatPrice(150)))).toBeInTheDocument()
    expect(firstRow.getByText('2')).toBeInTheDocument()

    const secondRow = within(rows[2])
    expect(secondRow.getByText('05/01/2026').closest('time')).toHaveAttribute(
      'dateTime',
      '2026-01-05',
    )
    expect(secondRow.getByText(normalizeSpaces(formatPrice(70.5)))).toBeInTheDocument()
    expect(secondRow.getByText('1')).toBeInTheDocument()
  })

  it('shows an explicit empty state when there are no sales periods', () => {
    const { container } = render(<SalesEvolutionChart puntos={[]} />)

    expect(
      screen.getByText('No hay ventas para el período seleccionado.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).not.toBeInTheDocument()
  })
})
