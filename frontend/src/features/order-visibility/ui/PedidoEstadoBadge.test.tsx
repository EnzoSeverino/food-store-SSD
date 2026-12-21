import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ESTADO_LABELS } from '@/shared/lib/order-status'

import { PedidoEstadoBadge } from './PedidoEstadoBadge'

describe('PedidoEstadoBadge', () => {
  it.each(Object.entries(ESTADO_LABELS))('renders the Spanish label for %s', (code, label) => {
    render(<PedidoEstadoBadge estado={code} />)

    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('falls back to the raw code for an unknown state', () => {
    render(<PedidoEstadoBadge estado="DESCONOCIDO" />)

    expect(screen.getByText('DESCONOCIDO')).toBeInTheDocument()
  })
})
