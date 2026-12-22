import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { PagoResponse, PagoStatus } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { PaymentResultView } from './PaymentResultView'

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

function renderView(node: React.ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>)
}

describe('PaymentResultView', () => {
  it('renders the success state with amount, update time and order state', () => {
    renderView(
      <PaymentResultView
        pago={buildPago('approved', { mp_status_detail: 'accredited' })}
        orderState="CONFIRMADO"
      />,
    )

    expect(screen.getByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
    expect(screen.getByText('Tu pago fue aprobado correctamente.')).toBeInTheDocument()
    expect(screen.getByText('Aprobado')).toBeInTheDocument()
    expect(screen.getByText('accredited')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    const time = document.querySelector('time')
    expect(time).toHaveAttribute('dateTime', '2026-12-21T12:01:00Z')
    expect(screen.queryByRole('link', { name: 'Reintentar pago' })).not.toBeInTheDocument()
  })

  it('renders the rejected state with detail and retry link', () => {
    renderView(
      <PaymentResultView
        pago={buildPago('rejected', { mp_status_detail: 'cc_rejected_insufficient_amount' })}
        orderState="PENDIENTE"
        retryHref="/pagar/15"
      />,
    )

    expect(
      screen.getByRole('heading', { name: 'El pago no se pudo completar' }),
    ).toBeInTheDocument()
    expect(screen.getByText('cc_rejected_insufficient_amount')).toBeInTheDocument()
    expect(screen.getByText('Rechazado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reintentar pago' })).toHaveAttribute(
      'href',
      '/pagar/15',
    )
  })

  it('renders the cancelled state with retry action', () => {
    const onRetry = vi.fn()
    renderView(
      <PaymentResultView pago={buildPago('cancelled')} onRetry={onRetry} />,
    )

    expect(screen.getByRole('heading', { name: 'Pago cancelado' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar pago' })).toBeInTheDocument()
  })

  it('calls onRetry when the retry button is clicked', async () => {
    const actor = userEvent.setup()
    const onRetry = vi.fn()
    renderView(<PaymentResultView pago={buildPago('rejected')} onRetry={onRetry} />)

    await actor.click(screen.getByRole('button', { name: 'Reintentar pago' }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it.each(['pending', 'in_process'] as const)(
    'renders the pending waiting state for %s without retry',
    (status) => {
      renderView(<PaymentResultView pago={buildPago(status)} retryHref="/pagar/15" />)

      expect(
        screen.getByRole('heading', { name: 'Pago pendiente de confirmación' }),
      ).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Actualizaremos el estado')
      expect(screen.queryByRole('link', { name: 'Reintentar pago' })).not.toBeInTheDocument()
    },
  )
})
