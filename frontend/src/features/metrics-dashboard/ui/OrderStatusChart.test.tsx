import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { OrderStatusChart } from './OrderStatusChart'

const items = [
  { estado_codigo: 'PENDIENTE' as const, cantidad: 2 },
  { estado_codigo: 'CONFIRMADO' as const, cantidad: 0 },
  { estado_codigo: 'EN_PREP' as const, cantidad: 0 },
  { estado_codigo: 'EN_CAMINO' as const, cantidad: 0 },
  { estado_codigo: 'ENTREGADO' as const, cantidad: 1 },
]

describe('OrderStatusChart', () => {
  it('exposes every state label and count in an accessible list', () => {
    render(<OrderStatusChart items={items} />)

    expect(
      screen.getByRole('heading', { name: 'Pedidos por estado' }),
    ).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Pedidos por estado' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(5)

    expect(within(rows[0]).getByText('Pendiente')).toBeInTheDocument()
    expect(within(rows[0]).getByText('2')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Confirmado')).toBeInTheDocument()
    expect(within(rows[2]).getByText('En preparación')).toBeInTheDocument()
    expect(within(rows[3]).getByText('En camino')).toBeInTheDocument()
    expect(within(rows[4]).getByText('Entregado')).toBeInTheDocument()
    expect(within(rows[4]).getByText('1')).toBeInTheDocument()
  })

  it('shows an explicit empty state when all state counts are zero', () => {
    const zeroed = items.map((item) => ({ ...item, cantidad: 0 }))
    const { container } = render(<OrderStatusChart items={zeroed} />)

    expect(
      screen.getByText('No hay pedidos para el período seleccionado.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('list', { name: 'Pedidos por estado' }),
    ).not.toBeInTheDocument()
    expect(container.querySelector('svg')).not.toBeInTheDocument()
  })

  it('shows an explicit empty state when there are no state items', () => {
    render(<OrderStatusChart items={[]} />)

    expect(
      screen.getByText('No hay pedidos para el período seleccionado.'),
    ).toBeInTheDocument()
  })
})
