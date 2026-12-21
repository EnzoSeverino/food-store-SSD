import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { HistorialEstadoPedido } from '@/shared/api'

import { OrderHistoryTimeline } from './OrderHistoryTimeline'

const history: HistorialEstadoPedido[] = [
  {
    id: 1,
    pedido_id: 15,
    estado_desde: null,
    estado_nuevo: 'PENDIENTE',
    usuario_id: 7,
    actor: 'Ada Lovelace',
    motivo: null,
    created_at: '2026-12-21T12:00:00Z',
  },
  {
    id: 2,
    pedido_id: 15,
    estado_desde: 'PENDIENTE',
    estado_nuevo: 'CONFIRMADO',
    usuario_id: null,
    actor: 'SISTEMA',
    motivo: null,
    created_at: '2026-12-21T12:01:00Z',
  },
  {
    id: 3,
    pedido_id: 15,
    estado_desde: 'CONFIRMADO',
    estado_nuevo: 'CANCELADO',
    usuario_id: 9,
    actor: 'Grace Hopper',
    motivo: 'Cliente desistió',
    created_at: '2026-12-21T12:02:00Z',
  },
]

describe('OrderHistoryTimeline', () => {
  it('renders chronological entries with labels, actor, timestamp and motive', () => {
    render(<OrderHistoryTimeline history={history} />)

    const list = screen.getByRole('list', { name: 'Historial de estados' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)

    expect(items[0]).toHaveTextContent('Inicio → Pendiente')
    expect(items[0]).toHaveTextContent('Actor: Ada Lovelace')
    expect(items[0]).not.toHaveTextContent('Motivo:')

    expect(items[1]).toHaveTextContent('Pendiente → Confirmado')
    expect(items[1]).toHaveTextContent('Actor: SISTEMA')

    expect(items[2]).toHaveTextContent('Confirmado → Cancelado')
    expect(items[2]).toHaveTextContent('Actor: Grace Hopper')
    expect(items[2]).toHaveTextContent('Motivo: Cliente desistió')

    const times = list.querySelectorAll('time')
    expect(times).toHaveLength(3)
    expect(times[0]).toHaveAttribute('dateTime', '2026-12-21T12:00:00Z')
    expect(times[2]).toHaveAttribute('dateTime', '2026-12-21T12:02:00Z')
    expect(times[0].textContent?.trim()).not.toBe('')
  })

  it('renders a loading state instead of the list', () => {
    render(<OrderHistoryTimeline loading />)

    expect(screen.getByText('Cargando historial...')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
  })

  it('renders an error state instead of the list', () => {
    render(<OrderHistoryTimeline history={history} error="No se pudo cargar el historial." />)

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el historial.')
    expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
  })

  it('renders an empty state when there are no entries', () => {
    render(<OrderHistoryTimeline history={[]} />)

    expect(screen.getByText('No hay cambios de estado registrados.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
  })
})
