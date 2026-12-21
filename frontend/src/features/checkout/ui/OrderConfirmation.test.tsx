import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import type { PedidoCreateResponse } from '@/shared/api'
import { usePaymentStore } from '@/shared/stores/payment-store'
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

function renderConfirmation() {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Routes>
        <Route path="/checkout" element={<OrderConfirmation pedido={pedido} />} />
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
    expect(screen.getByText((_, el) => el?.textContent === 'Total').closest('div')).toHaveTextContent(
      '$ 2.550,00',
    )
    expect(screen.getByText(/Av\. Siempre Viva 742, 2B, Springfield \(1234\)/)).toBeInTheDocument()
    expect(screen.getByText('MercadoPago')).toBeInTheDocument()
    expect(screen.getByText('Notas: Tocar timbre')).toBeInTheDocument()
  })

  it('starts the payment flow and navigates to the payment placeholder', async () => {
    const actor = userEvent.setup()
    renderConfirmation()

    await actor.click(screen.getByRole('button', { name: 'Ir a pagar' }))

    expect(screen.getByText('payment route')).toBeInTheDocument()
    expect(usePaymentStore.getState().pedidoId).toBe(42)
    expect(usePaymentStore.getState().checkoutStep).toBe('preference')
  })

  it('navigates to the order detail placeholder', async () => {
    const actor = userEvent.setup()
    renderConfirmation()

    await actor.click(screen.getByRole('button', { name: 'Ver detalle del pedido' }))

    expect(screen.getByText('detail route')).toBeInTheDocument()
  })
})
