import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ESTADO_LABELS } from '@/shared/lib/order-status'

import { PedidoEstadoBadge, pedidoEstadoBadgeVariant } from './PedidoEstadoBadge'

describe('PedidoEstadoBadge', () => {
  it.each(Object.entries(ESTADO_LABELS))('renders the Spanish label for %s', (code, label) => {
    render(<PedidoEstadoBadge estado={code} />)

    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('maps each order state to a unique semantic badge variant', () => {
    expect(pedidoEstadoBadgeVariant('PENDIENTE')).toBe('warning')
    expect(pedidoEstadoBadgeVariant('CONFIRMADO')).toBe('info')
    expect(pedidoEstadoBadgeVariant('EN_PREP')).toBe('brand')
    expect(pedidoEstadoBadgeVariant('EN_CAMINO')).toBe('accent')
    expect(pedidoEstadoBadgeVariant('ENTREGADO')).toBe('success')
    expect(pedidoEstadoBadgeVariant('CANCELADO')).toBe('error')
    expect(pedidoEstadoBadgeVariant('DESCONOCIDO')).toBe('neutral')

    const variants = Object.keys(ESTADO_LABELS).map((code) => pedidoEstadoBadgeVariant(code))
    expect(new Set(variants).size).toBe(6)
  })

  it('falls back to the raw code for an unknown state', () => {
    render(<PedidoEstadoBadge estado="DESCONOCIDO" />)

    expect(screen.getByText('DESCONOCIDO')).toBeInTheDocument()
  })
})
