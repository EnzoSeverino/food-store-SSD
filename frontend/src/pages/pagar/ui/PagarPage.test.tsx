import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sdkMocks = vi.hoisted(() => ({
  initMercadoPago: vi.fn(),
  formData: {
    token: 'tok-1',
    payment_method_id: 'master',
    installments: 1,
    issuer_id: 'issuer-9',
  } as { token: string; payment_method_id: string; installments: number; issuer_id?: string },
}))

vi.mock('@mercadopago/sdk-react', () => ({
  initMercadoPago: sdkMocks.initMercadoPago,
  CardPayment: (props: {
    initialization: { amount: number }
    onSubmit: (data: typeof sdkMocks.formData) => Promise<void>
  }) => (
    <div data-testid="card-payment-brick">
      <span data-testid="brick-amount">{props.initialization.amount}</span>
      <button type="button" onClick={() => void props.onSubmit(sdkMocks.formData)}>
        submit-payment
      </button>
    </div>
  ),
}))

const envMocks = vi.hoisted(() => ({
  getMpPublicKey: vi.fn<() => string | null>(),
}))

vi.mock('@/shared/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/config/env')>()
  return { ...actual, getMpPublicKey: envMocks.getMpPublicKey }
})

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPedido: vi.fn(),
    crearPago: vi.fn(),
  }
})

import {
  ApiError,
  crearPago,
  getPedido,
  type PedidoDetailResponse,
  type PagoResponse,
} from '@/shared/api'
import { resetMercadoPagoSdkInitForTests } from '@/features/payments'
import { formatPrice } from '@/shared/lib'

import { PagarPage } from './PagarPage'

const mockedGetPedido = vi.mocked(getPedido)
const mockedCrearPago = vi.mocked(crearPago)

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

function buildDetail(overrides: Partial<PedidoDetailResponse> = {}): PedidoDetailResponse {
  return {
    id: 15,
    estado_codigo: 'PENDIENTE',
    forma_pago_codigo: 'TARJETA',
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
    items: [
      {
        producto_id: 10,
        nombre_snapshot: 'Milanesa',
        precio_snapshot: 1250,
        cantidad: 2,
        personalizacion: [],
        exclusiones: [],
        nota: null,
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
    ...overrides,
  }
}

const approvedPago: PagoResponse = {
  id: 1,
  pedido_id: 15,
  mp_payment_id: 'ORD-123',
  mp_status: 'approved',
  mp_status_detail: 'accredited',
  external_reference: '15',
  monto: 2550,
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:01:00Z',
}

function renderPage(path = '/pagar/15') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  const router = createMemoryRouter(
    [
      { path: '/pagar/:pedidoId', element: <PagarPage /> },
      { path: '/pagar/:pedidoId/resultado', element: <p>resultado page</p> },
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
  resetMercadoPagoSdkInitForTests()
  envMocks.getMpPublicKey.mockReturnValue('TEST-public-key')
  sdkMocks.formData = {
    token: 'tok-1',
    payment_method_id: 'master',
    installments: 1,
    issuer_id: 'issuer-9',
  }
  mockedGetPedido.mockReset()
  mockedCrearPago.mockReset()
  mockedGetPedido.mockResolvedValue(buildDetail())
  mockedCrearPago.mockResolvedValue(approvedPago)
})

describe('PagarPage', () => {
  it('renders the order amount and card brick, submits the payment and navigates to the result page', async () => {
    const actor = userEvent.setup()
    const router = renderPage()

    expect(await screen.findByRole('heading', { name: 'Pagar pedido #15' })).toBeInTheDocument()
    expect(screen.getByText('Total a pagar')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
    expect(screen.getByTestId('card-payment-brick')).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'submit-payment' }))

    await waitFor(() =>
      expect(mockedCrearPago).toHaveBeenCalledWith({
        pedido_id: 15,
        card_token: 'tok-1',
        payment_method_id: 'master',
        installments: 1,
        issuer_id: 'issuer-9',
      }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe('/pagar/15/resultado'))
    expect(await screen.findByText('resultado page')).toBeInTheDocument()
  })

  it('shows a closed-order message and no brick when the order is not pending', async () => {
    mockedGetPedido.mockResolvedValue(buildDetail({ estado_codigo: 'CONFIRMADO' }))

    renderPage()

    expect(
      await screen.findByText(
        'Este pedido ya no está pendiente de pago, por lo que no se puede pagar.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
  })

  it.each(['EFECTIVO', 'TRANSFERENCIA'])(
    'shows a non-online message and no payment panel for %s orders',
    async (formaPago) => {
      mockedGetPedido.mockResolvedValue(buildDetail({ forma_pago_codigo: formaPago }))

      renderPage()

      expect(await screen.findByText(/Este pedido no requiere pago online\./)).toBeInTheDocument()
      expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Ir a MercadoPago' })).not.toBeInTheDocument()
    },
  )

  it('renders CheckoutProPanel for MERCADOPAGO orders and keeps it open for checkout_pro_pending', async () => {
    mockedGetPedido.mockResolvedValue(
      buildDetail({
        forma_pago_codigo: 'MERCADOPAGO',
        pago: {
          ...approvedPago,
          mp_payment_id: null,
          mp_status: 'pending',
          mp_status_detail: 'checkout_pro_pending',
        },
      }),
    )

    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'MercadoPago Checkout Pro' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ir a MercadoPago' })).toBeInTheDocument()
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
  })

  it('shows a loading state while fetching the order', () => {
    let resolveOrder: (value: PedidoDetailResponse) => void = () => undefined
    mockedGetPedido.mockImplementationOnce(
      () =>
        new Promise<PedidoDetailResponse>((resolve) => {
          resolveOrder = resolve
        }),
    )

    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Cargando pedido...')
    resolveOrder(buildDetail())
  })

  it('shows an error alert when the order cannot be loaded', async () => {
    mockedGetPedido.mockRejectedValue(
      new ApiError({ status: 500, type: 'urn:foodstore:error:internal', title: 'Internal' }),
    )

    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno')
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
  })

  it('rejects an invalid order id without calling the API', () => {
    renderPage('/pagar/abc')

    expect(screen.getByRole('alert')).toHaveTextContent('El número de pedido no es válido.')
    expect(mockedGetPedido).not.toHaveBeenCalled()
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
  })

  it('shows a configuration alert from the card panel when the public key is missing', async () => {
    envMocks.getMpPublicKey.mockReturnValue(null)

    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pagar pedido #15' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('VITE_MERCADOPAGO_PUBLIC_KEY')
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
  })

  it.each(['pending', 'in_process'] as const)(
    'redirects to result page without mounting the brick when an attempt is %s',
    async (status) => {
      mockedGetPedido.mockResolvedValue(
        buildDetail({
          pago: { ...approvedPago, mp_status: status, mp_status_detail: 'waiting' },
        }),
      )

      const router = renderPage()

      expect(await screen.findByText('resultado page')).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/pagar/15/resultado')
      expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
    },
  )

  it.each(['rejected', 'cancelled'] as const)(
    'mounts the brick for retry when the latest attempt is %s',
    async (status) => {
      mockedGetPedido.mockResolvedValue(
        buildDetail({
          pago: { ...approvedPago, mp_status: status, mp_status_detail: 'retry' },
        }),
      )

      renderPage()

      expect(await screen.findByTestId('card-payment-brick')).toBeInTheDocument()
    },
  )
})
