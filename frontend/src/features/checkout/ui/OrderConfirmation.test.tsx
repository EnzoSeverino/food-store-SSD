import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import type { PedidoCreateResponse, PedidoDetailResponse } from '@/shared/api'
import { resetStores } from '@/test/reset-stores'

import { OrderConfirmation } from './OrderConfirmation'

const pedido: PedidoCreateResponse = {
  id: 42,
  estado_codigo: 'PENDIENTE',
  forma_pago_codigo: 'MERCADOPAGO',
  subtotal: 2500,
  costo_envio: 50,
  total: 2550,
  notas: 'Tocar timbre',
  direccion_snapshot: {
    direccion_id: 3,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
  },
  items: [
    {
      producto_id: 10,
      nombre_snapshot: 'Milanesa',
      precio_snapshot: 1250,
      cantidad: 2,
      personalizacion: [5],
      nota: 'Sin cebolla',
      subtotal: 2500,
    },
  ],
  created_at: '2026-12-21T12:00:00Z',
}

const pedidoDetail: PedidoDetailResponse = {
  id: 42,
  estado_codigo: 'EN_PREP',
  forma_pago_codigo: 'EFECTIVO',
  subtotal: 2500,
  costo_envio: 50,
  total: 2550,
  pago: null,
  notas: 'Sin picante',
  direccion_snapshot: {
    direccion_id: 3,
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
      personalizacion: [5],
      exclusiones: [{ ingrediente_id: 5, nombre: 'Cebolla' }],
      nota: 'Sin sal',
      subtotal: 2500,
    },
  ],
  historial: [],
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:05:00Z',
}

function renderConfirmation(order: PedidoCreateResponse | PedidoDetailResponse = pedido) {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Routes>
        <Route path="/checkout" element={<OrderConfirmation pedido={order} />} />
        <Route path="/pagar/:pedidoId" element={<p>payment route</p>} />
        <Route path="/pedidos/:pedidoId" element={<p>detail route</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetStores()
})

describe('OrderConfirmation', () => {
  it('shows order number, status, item snapshots, totals, address and payment method', () => {
    renderConfirmation()

    expect(screen.getByRole('heading', { name: 'Pedido confirmado' })).toBeInTheDocument()
    expect(screen.getByText('Pedido #42')).toBeInTheDocument()
    expect(screen.getByText('PENDIENTE - Esperando pago')).toBeInTheDocument()
    expect(screen.getByText('Milanesa')).toBeInTheDocument()
    expect(screen.getByText('Cantidad: 2 × $ 1.250,00')).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: 5')).toBeInTheDocument()
    expect(screen.getByText('Nota: Sin cebolla')).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.textContent === 'Total').closest('div'),
    ).toHaveTextContent('$ 2.550,00')
    expect(screen.getByText(/Av\. Siempre Viva 742, 2B, Springfield \(1234\)/)).toBeInTheDocument()
    expect(screen.getByText('MercadoPago')).toBeInTheDocument()
    expect(screen.getByText('Notas: Tocar timbre')).toBeInTheDocument()
  })

  it('renders a rehydrated detail with canonical state and resolved exclusion names', () => {
    renderConfirmation(pedidoDetail)

    expect(screen.getByText('Pedido #42')).toBeInTheDocument()
    expect(screen.getByText('En preparación')).toBeInTheDocument()
    expect(screen.queryByText('PENDIENTE - Esperando pago')).not.toBeInTheDocument()
    expect(screen.getByText('Milanesa')).toBeInTheDocument()
    expect(screen.getByText('Cantidad: 2 × $ 1.250,00')).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: Cebolla')).toBeInTheDocument()
    expect(screen.queryByText('Exclusiones: 5')).not.toBeInTheDocument()
    expect(screen.getByText('Nota: Sin sal')).toBeInTheDocument()
    expect(screen.getByText(/Av\. Siempre Viva 742, 2B, Springfield \(1234\)/)).toBeInTheDocument()
    expect(screen.getByText('Efectivo')).toBeInTheDocument()
    expect(screen.getByText('Notas: Sin picante')).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.textContent === 'Total').closest('div'),
    ).toHaveTextContent('$ 2.550,00')
    expect(screen.queryByRole('button', { name: 'Ir a pagar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido' })).toBeInTheDocument()
  })

  it.each([
    {
      label: 'EFECTIVO PENDIENTE',
      override: { forma_pago_codigo: 'EFECTIVO', estado_codigo: 'PENDIENTE' as const },
    },
    {
      label: 'TRANSFERENCIA PENDIENTE',
      override: { forma_pago_codigo: 'TRANSFERENCIA', estado_codigo: 'PENDIENTE' as const },
    },
    {
      label: 'MERCADOPAGO CONFIRMADO',
      override: { forma_pago_codigo: 'MERCADOPAGO', estado_codigo: 'CONFIRMADO' as const },
    },
  ])('hides Ir a pagar for $label orders', ({ override }) => {
    renderConfirmation({ ...pedidoDetail, ...override })

    expect(screen.queryByRole('button', { name: 'Ir a pagar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido' })).toBeInTheDocument()
  })

  it('shows Ir a pagar for TARJETA PENDIENTE orders', () => {
    renderConfirmation({
      ...pedidoDetail,
      forma_pago_codigo: 'TARJETA',
      estado_codigo: 'PENDIENTE',
    })

    expect(screen.getByRole('button', { name: 'Ir a pagar' })).toBeInTheDocument()
  })

  it('keeps the pending payment copy for a rehydrated PENDIENTE order', () => {
    renderConfirmation({ ...pedidoDetail, estado_codigo: 'PENDIENTE' })

    expect(screen.getByText('PENDIENTE - Esperando pago')).toBeInTheDocument()
  })

  it('starts the payment flow and navigates to the payment placeholder', async () => {
    const actor = userEvent.setup()
    renderConfirmation()

    await actor.click(screen.getByRole('button', { name: 'Ir a pagar' }))

    expect(screen.getByText('payment route')).toBeInTheDocument()
  })

  it('navigates to the order detail route', async () => {
    const actor = userEvent.setup()
    renderConfirmation()

    await actor.click(screen.getByRole('button', { name: 'Ver detalle del pedido' }))

    expect(screen.getByText('detail route')).toBeInTheDocument()
  })
})
