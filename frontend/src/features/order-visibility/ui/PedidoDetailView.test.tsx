import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { PedidoDetailResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { PedidoDetailView } from './PedidoDetailView'

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

const detail: PedidoDetailResponse = {
  id: 15,
  estado_codigo: 'EN_PREP',
  forma_pago_codigo: 'EFECTIVO',
  notas: 'Tocar timbre',
  direccion_snapshot: {
    direccion_id: 4,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
  },
  cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@example.com' },
  items: [
    {
      producto_id: 10,
      nombre_snapshot: 'Milanesa',
      precio_snapshot: 1250,
      cantidad: 2,
      personalizacion: [5, 6],
      exclusiones: [
        { ingrediente_id: 5, nombre: 'Cebolla' },
        { ingrediente_id: 6, nombre: 'Morrón' },
      ],
      nota: 'Sin sal',
      subtotal: 2500,
    },
  ],
  historial: [],
  subtotal: 2500,
  costo_envio: 50,
  total: 2550,
  pago: null,
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:05:00Z',
}

describe('PedidoDetailView', () => {
  it('renders order number, state, snapshot items, exclusions, notes, address, payment and totals', () => {
    render(<PedidoDetailView detail={detail} />)

    expect(screen.getByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
    expect(screen.getByText('En preparación')).toBeInTheDocument()
    expect(screen.getByText('Milanesa')).toBeInTheDocument()
    expect(screen.getByText(`Cantidad: 2 × ${price(1250)}`)).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: Cebolla, Morrón')).toBeInTheDocument()
    expect(screen.getByText('Nota: Sin sal')).toBeInTheDocument()
    expect(screen.getByText(`Subtotal: ${price(2500)}`)).toBeInTheDocument()
    expect(screen.getByText('Av. Siempre Viva 742, 2B, Springfield (1234)')).toBeInTheDocument()
    expect(screen.getByText('Efectivo')).toBeInTheDocument()
    expect(screen.getByText('Notas: Tocar timbre')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
  })

  it('hides client data by default and shows name and email when showClient is set', () => {
    const { rerender } = render(<PedidoDetailView detail={detail} />)

    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument()

    rerender(<PedidoDetailView detail={detail} showClient />)

    expect(screen.getByRole('heading', { name: 'Cliente' })).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
  })

  it('omits exclusion and note lines when the item and order have none', () => {
    const emptyNotesDetail: PedidoDetailResponse = {
      ...detail,
      notas: null,
      items: [
        {
          ...detail.items[0],
          personalizacion: [],
          exclusiones: [],
          nota: null,
        },
      ],
    }

    render(<PedidoDetailView detail={emptyNotesDetail} />)

    expect(screen.queryByText(/Exclusiones:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Nota:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Notas:/)).not.toBeInTheDocument()
  })
})
