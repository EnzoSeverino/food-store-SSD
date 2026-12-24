import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatPrice } from '@/shared/lib'

import { TopProductsChart } from './TopProductsChart'

const normalizeSpaces = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

const items = [
  { producto_id: 1, nombre: 'Milanesa', cantidad_vendida: 3, ingreso_total: 450 },
  { producto_id: 2, nombre: 'Empanada', cantidad_vendida: 2, ingreso_total: 100.5 },
]

describe('TopProductsChart', () => {
  it('exposes product names, quantities and revenues in an accessible table', () => {
    render(<TopProductsChart items={items} />)

    expect(
      screen.getByRole('heading', { name: 'Productos más vendidos' }),
    ).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Ranking de productos' })
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3)

    const firstRow = within(rows[1])
    expect(firstRow.getByText('Milanesa')).toBeInTheDocument()
    expect(firstRow.getByText('3')).toBeInTheDocument()
    expect(firstRow.getByText(normalizeSpaces(formatPrice(450)))).toBeInTheDocument()

    const secondRow = within(rows[2])
    expect(secondRow.getByText('Empanada')).toBeInTheDocument()
    expect(secondRow.getByText('2')).toBeInTheDocument()
    expect(secondRow.getByText(normalizeSpaces(formatPrice(100.5)))).toBeInTheDocument()
  })

  it('shows an explicit empty state when there are no ranked products', () => {
    const { container } = render(<TopProductsChart items={[]} />)

    expect(
      screen.getByText('No hay productos vendidos en el período seleccionado.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).not.toBeInTheDocument()
  })
})
