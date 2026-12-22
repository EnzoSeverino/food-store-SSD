import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import type { PagoResponse, PagoStatus } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { PaymentStatusSection } from './PaymentStatusSection'

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

function buildPago(status: PagoStatus, overrides: Partial<PagoResponse> = {}): PagoResponse {
  return {
    id: 1,
    pedido_id: 15,
    mp_payment_id: 'ORD-123',
    mp_status: status,
    mp_status_detail: null,
    external_reference: '15',
    monto: 2550,
    created_at: '2026-12-21T12:00:00Z',
    updated_at: '2026-12-21T12:01:00Z',
    ...overrides,
  }
}

const payablePedido = {
  id: 15,
  estado_codigo: 'PENDIENTE',
  forma_pago_codigo: 'MERCADOPAGO',
}

function renderSection(
  props: Partial<React.ComponentProps<typeof PaymentStatusSection>> = {},
) {
  return render(
    <MemoryRouter>
      <PaymentStatusSection
        pedido={payablePedido}
        pago={null}
        {...props}
      />
    </MemoryRouter>,
  )
}

describe('PaymentStatusSection', () => {
  it('shows "Pagar ahora" linking to the payment page when there are no attempts', () => {
    renderSection()

    expect(screen.getByText('Todavía no hay intentos de pago.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pagar ahora' })).toHaveAttribute(
      'href',
      '/pagar/15',
    )
  })

  it.each(['rejected', 'cancelled'] as const)(
    'shows status, amount, update time and "Reintentar pago" after %s',
    (status) => {
      renderSection({
        pago: buildPago(status, { mp_status_detail: 'cc_rejected_detail' }),
      })

      expect(screen.getByText(status === 'rejected' ? 'Rechazado' : 'Cancelado')).toBeInTheDocument()
      expect(screen.getByText('cc_rejected_detail')).toBeInTheDocument()
      expect(screen.getByText(price(2550))).toBeInTheDocument()
      const time = document.querySelector('time')
      expect(time).toHaveAttribute('dateTime', '2026-12-21T12:01:00Z')
      expect(screen.getByRole('link', { name: 'Reintentar pago' })).toHaveAttribute(
        'href',
        '/pagar/15',
      )
    },
  )

  it('shows the approved state without a pay action', () => {
    renderSection({ pago: buildPago('approved', { mp_status_detail: 'accredited' }) })

    expect(screen.getByText('Aprobado')).toBeInTheDocument()
    expect(screen.getByText('accredited')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it.each(['pending', 'in_process'] as const)(
    'shows the active status without a pay action (%s)',
    (status) => {
      renderSection({ pago: buildPago(status) })

      expect(screen.getByText(status === 'pending' ? 'Pendiente' : 'En proceso')).toBeInTheDocument()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    },
  )

  it.each(['EFECTIVO', 'TRANSFERENCIA'])(
    'does not show a card action for %s orders',
    (formaPago) => {
      renderSection({ pedido: { ...payablePedido, forma_pago_codigo: formaPago }, pago: null })

      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    },
  )

  it('does not show a card action for non-pending orders', () => {
    renderSection({ pedido: { ...payablePedido, estado_codigo: 'CONFIRMADO' }, pago: null })

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('hides the action when showAction is false even for payable orders', () => {
    renderSection({ showAction: false, pago: null })

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
