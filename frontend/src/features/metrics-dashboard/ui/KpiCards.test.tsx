import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatPrice } from '@/shared/lib'

import { KpiCards } from './KpiCards'

const normalizeSpaces = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

describe('KpiCards', () => {
  it('renders sales, orders and registered users as an accessible definition list', () => {
    render(<KpiCards totalVentas={1234.5} cantidadPedidos={1234} usuariosRegistrados={42} />)

    expect(screen.getByRole('region', { name: 'Indicadores del período' })).toBeInTheDocument()
    expect(screen.getByText('Ventas del período')).toBeInTheDocument()
    expect(screen.getByText(normalizeSpaces(formatPrice(1234.5)))).toBeInTheDocument()
    expect(screen.getByText('Pedidos')).toBeInTheDocument()
    expect(screen.getByText('1.234')).toBeInTheDocument()
    expect(screen.getByText('Usuarios registrados')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('renders zero KPIs explicitly', () => {
    render(<KpiCards totalVentas={0} cantidadPedidos={0} usuariosRegistrados={0} />)

    expect(screen.getByText(normalizeSpaces(formatPrice(0)))).toBeInTheDocument()
    expect(screen.getAllByText('0')).toHaveLength(2)
  })
})
