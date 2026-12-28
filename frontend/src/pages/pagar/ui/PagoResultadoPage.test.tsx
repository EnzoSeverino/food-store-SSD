import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPago: vi.fn(),
    getPedido: vi.fn(),
    crearPago: vi.fn(),
    sincronizarPago: vi.fn(),
  }
})

import {
  ApiError,
  crearPago,
  getPago,
  getPedido,
  sincronizarPago,
  type PedidoDetailResponse,
  type PagoResponse,
  type PagoStatus,
} from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { PagoResultadoPage } from './PagoResultadoPage'

const mockedGetPago = vi.mocked(getPago)
const mockedGetPedido = vi.mocked(getPedido)
const mockedCrearPago = vi.mocked(crearPago)
const mockedSincronizarPago = vi.mocked(sincronizarPago)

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

function buildDetail(overrides: Partial<PedidoDetailResponse> = {}): PedidoDetailResponse {
  return {
    id: 15,
    estado_codigo: 'CONFIRMADO',
    forma_pago_codigo: 'MERCADOPAGO',
    notas: null,
    direccion_snapshot: {
      direccion_id: 4,
      calle: 'Av. Siempre Viva',
      numero: '742',
      piso_departamento: null,
      ciudad: 'Springfield',
      codigo_postal: '1234',
    },
    cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@example.com' },
    items: [],
    historial: [],
    subtotal: 2500,
    costo_envio: 50,
    total: 2550,
    pago: null,
    created_at: '2026-12-21T12:00:00Z',
    updated_at: '2026-12-21T12:05:00Z',
    ...overrides,
  }
}

function renderPage(path = '/pagar/15/resultado') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  const router = createMemoryRouter(
    [
      { path: '/pagar/:pedidoId/resultado', element: <PagoResultadoPage /> },
      { path: '/pagar/:pedidoId', element: <p>pagar page</p> },
      { path: '/pedidos', element: <p>orders page</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetPago.mockReset()
  mockedGetPedido.mockReset()
  mockedCrearPago.mockReset()
  mockedSincronizarPago.mockReset()
  mockedGetPago.mockResolvedValue(buildPago('approved', { mp_status_detail: 'accredited' }))
  mockedGetPedido.mockResolvedValue(buildDetail())
  mockedSincronizarPago.mockResolvedValue(buildPago('pending'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('PagoResultadoPage', () => {
  it('renders the success state with the updated order state', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(screen.getByText('accredited')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
    expect(mockedGetPago).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })
    expect(mockedGetPedido).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })
    expect(screen.queryByRole('link', { name: 'Reintentar pago' })).not.toBeInTheDocument()
  })

  it('renders the failure state with detail and retry navigation without creating a new attempt', async () => {
    const actor = userEvent.setup()
    mockedGetPago.mockResolvedValue(
      buildPago('rejected', { mp_status_detail: 'cc_rejected_other_reason' }),
    )
    mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))
    const router = renderPage()

    expect(
      await screen.findByRole('heading', { name: 'El pago no se pudo completar' }),
    ).toBeInTheDocument()
    expect(screen.getByText('cc_rejected_other_reason')).toBeInTheDocument()
    const retry = screen.getByRole('link', { name: 'Reintentar pago' })
    expect(retry).toHaveAttribute('href', '/pagar/15')

    await actor.click(retry)

    expect(await screen.findByText('pagar page')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pagar/15')
    expect(mockedCrearPago).not.toHaveBeenCalled()
    expect(mockedGetPago).toHaveBeenCalledTimes(1)
  })

  it('renders the cancelled state with a retry link', async () => {
    mockedGetPago.mockResolvedValue(buildPago('cancelled', { mp_status_detail: 'expired' }))
    mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pago cancelado' })).toBeInTheDocument()
    expect(screen.getByText('expired')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reintentar pago' })).toHaveAttribute(
      'href',
      '/pagar/15',
    )
  })

  it.each(['pending', 'in_process'] as const)(
    'renders the waiting state for %s with polling and no retry action',
    async (status) => {
      mockedGetPago.mockResolvedValue(buildPago(status))
      mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))

      renderPage()

      expect(
        await screen.findByRole('heading', { name: 'Pago pendiente de confirmación' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Actualizaremos el estado automáticamente.')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Reintentar pago' })).not.toBeInTheDocument()
    },
  )

  it('stops polling after the payment becomes terminal', async () => {
    vi.useFakeTimers()
    mockedGetPago
      .mockReset()
      .mockResolvedValueOnce(buildPago('pending'))
      .mockResolvedValueOnce(buildPago('approved'))
      .mockResolvedValue(buildPago('approved'))

    renderPage()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(2)
  })

  it('shows an error alert when the payment query fails', async () => {
    mockedGetPago.mockRejectedValue(
      new ApiError({ status: 500, type: 'urn:foodstore:error:internal', title: 'Internal' }),
    )

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
    expect(screen.queryByRole('heading', { name: 'Pago aprobado' })).not.toBeInTheDocument()
  })

  it('shows a not-found state when the order has no payment attempt', async () => {
    mockedGetPago.mockRejectedValue(
      new ApiError({ status: 404, type: 'urn:foodstore:error:not-found', title: 'Not Found' }),
    )

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No encontramos el pago de este pedido.',
    )
  })

  it('keeps the payment result visible when the order detail fails to load', async () => {
    mockedGetPedido.mockRejectedValue(
      new ApiError({ status: 500, type: 'urn:foodstore:error:internal', title: 'Internal' }),
    )

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
  })

  it('rejects an invalid order id without calling the API', () => {
    renderPage('/pagar/abc/resultado')

    expect(screen.getByRole('alert')).toHaveTextContent('El número de pedido no es válido.')
    expect(mockedGetPago).not.toHaveBeenCalled()
    expect(mockedGetPedido).not.toHaveBeenCalled()
  })

  it('invalidates order detail when payment transitions from pending to approved so state updates', async () => {
    vi.useFakeTimers()
    mockedGetPago
      .mockReset()
      .mockResolvedValueOnce(buildPago('pending'))
      .mockResolvedValue(buildPago('approved', { mp_status_detail: 'accredited' }))
    mockedGetPedido
      .mockReset()
      .mockResolvedValueOnce(buildDetail({ estado_codigo: 'PENDIENTE' }))
      .mockResolvedValue(buildDetail({ estado_codigo: 'CONFIRMADO' }))

    renderPage()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByRole('heading', { name: 'Pago pendiente de confirmación' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Pendiente')).toHaveLength(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
      await Promise.resolve()
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(20)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(mockedGetPedido.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('shows manual refresh action after polling times out and resumes polling when clicked', async () => {
    vi.useFakeTimers()
    mockedGetPago.mockReset().mockResolvedValue(buildPago('pending'))
    mockedGetPedido.mockReset().mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))

    renderPage()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(screen.getByText('Actualizaremos el estado automáticamente.')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_100)
    })
    const refreshButton = screen.getByRole('button', { name: 'Actualizar estado' })
    expect(refreshButton).toBeInTheDocument()

    const callsBefore = mockedGetPago.mock.calls.length
    await act(async () => {
      refreshButton.click()
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(mockedGetPago.mock.calls.length).toBeGreaterThan(callsBefore)
  })

  it('keeps the pending view visible and shows a warning on transient polling errors', async () => {
    vi.useFakeTimers()
    mockedGetPago
      .mockReset()
      .mockResolvedValueOnce(buildPago('pending'))
      .mockRejectedValueOnce(
        new ApiError({
          status: 503,
          type: 'urn:foodstore:error:unavailable',
          title: 'Unavailable',
        }),
      )
      .mockResolvedValueOnce(buildPago('approved'))
    mockedGetPedido.mockReset().mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))

    renderPage()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(
      screen.getByRole('heading', { name: 'Pago pendiente de confirmación' }),
    ).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(
      screen.getByRole('heading', { name: 'Pago pendiente de confirmación' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Seguiremos intentando automáticamente/)).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(screen.getByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
  })

  it('shows a loading state while fetching the payment status', () => {
    let resolvePago: (value: PagoResponse) => void = () => undefined
    mockedGetPago.mockImplementationOnce(
      () =>
        new Promise<PagoResponse>((resolve) => {
          resolvePago = resolve
        }),
    )

    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Cargando estado del pago...')
    resolvePago(buildPago('approved'))
  })

  it('auto-synchronizes once for checkout_pro_pending and promotes approved status', async () => {
    mockedGetPago.mockResolvedValue(
      buildPago('pending', { mp_payment_id: null, mp_status_detail: 'checkout_pro_pending' }),
    )
    mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))
    mockedSincronizarPago.mockResolvedValue(
      buildPago('approved', { mp_payment_id: '196608698989', mp_status_detail: 'accredited' }),
    )

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument()
    expect(mockedSincronizarPago).toHaveBeenCalledTimes(1)
    expect(mockedSincronizarPago).toHaveBeenCalledWith(15)
  })

  it('auto-synchronizes when returning with payment_id query param and supports manual refresh', async () => {
    mockedGetPago.mockResolvedValue(buildPago('pending'))
    mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'PENDIENTE' }))
    mockedSincronizarPago.mockResolvedValue(buildPago('pending'))

    renderPage('/pagar/15/resultado?payment_id=12345&status=approved')

    expect(
      await screen.findByRole('heading', { name: 'Pago pendiente de confirmación' }),
    ).toBeInTheDocument()
    expect(mockedSincronizarPago).toHaveBeenCalledTimes(1)
    expect(mockedSincronizarPago).toHaveBeenCalledWith(15)
  })
})
