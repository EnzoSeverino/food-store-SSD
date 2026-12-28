import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  avanzarEstado,
  getPedido,
  type HistorialEstadoPedido,
  type PedidoDetailResponse,
} from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'

import { PedidoDetallePage } from './PedidoDetallePage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPedido: vi.fn(),
    avanzarEstado: vi.fn(),
  }
})

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

const mockedGetPedido = vi.mocked(getPedido)
const mockedAvanzarEstado = vi.mocked(avanzarEstado)

const pendingEntry: HistorialEstadoPedido = {
  id: 1,
  pedido_id: 15,
  estado_desde: null,
  estado_nuevo: 'PENDIENTE',
  usuario_id: 7,
  actor: 'Ada Lovelace',
  motivo: null,
  created_at: '2026-12-21T12:00:00Z',
}

const confirmedEntry: HistorialEstadoPedido = {
  id: 2,
  pedido_id: 15,
  estado_desde: 'PENDIENTE',
  estado_nuevo: 'CONFIRMADO',
  usuario_id: null,
  actor: 'SISTEMA',
  motivo: 'Pago confirmado',
  created_at: '2026-12-21T12:01:00Z',
}

const enPrepEntry: HistorialEstadoPedido = {
  id: 3,
  pedido_id: 15,
  estado_desde: 'CONFIRMADO',
  estado_nuevo: 'EN_PREP',
  usuario_id: 10,
  actor: 'Gestor Pedidos',
  motivo: null,
  created_at: '2026-12-21T12:02:00Z',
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
      personalizacion: [5],
      exclusiones: [{ ingrediente_id: 5, nombre: 'Cebolla' }],
      nota: 'Sin sal',
      subtotal: 2500,
    },
  ],
  historial: [pendingEntry, confirmedEntry, enPrepEntry],
  subtotal: 2500,
  costo_envio: 50,
  total: 2550,
  pago: null,
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:02:00Z',
}

type PagoDetail = NonNullable<PedidoDetailResponse['pago']>

function buildPayment(
  status: PagoDetail['mp_status'],
  overrides: Partial<PagoDetail> = {},
): PagoDetail {
  return {
    id: 3,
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

function renderAt(path = '/pedidos/15') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pedidos/:pedidoId" element={<PedidoDetallePage />} />
          <Route path="/pedidos" element={<p>orders list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetPedido.mockResolvedValue(detail)
})

describe('PedidoDetallePage', () => {
  it('renders the order detail and history timeline without transition actions', async () => {
    renderAt()

    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
    expect(screen.getByText('En preparación')).toBeInTheDocument()
    expect(screen.getByText('Milanesa')).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: Cebolla')).toBeInTheDocument()
    expect(screen.getByText('Nota: Sin sal')).toBeInTheDocument()
    expect(screen.getByText('Av. Siempre Viva 742, 2B, Springfield (1234)')).toBeInTheDocument()
    expect(screen.getByText(price(2550))).toBeInTheDocument()
    expect(screen.getByText('Notas: Tocar timbre')).toBeInTheDocument()
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument()
    expect(mockedGetPedido).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })

    const timeline = screen.getByRole('list', { name: 'Historial de estados' })
    const entries = within(timeline).getAllByRole('listitem')
    expect(entries).toHaveLength(3)
    expect(entries[0]).toHaveTextContent('Inicio → Pendiente')
    expect(entries[1]).toHaveTextContent('Pendiente → Confirmado')
    expect(entries[2]).toHaveTextContent('Confirmado → En preparación')
    expect(entries[2]).toHaveTextContent('Actor: Gestor Pedidos')

    expect(screen.queryByRole('button', { name: 'Iniciar preparación' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar en camino' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver a mis pedidos/ })).toHaveAttribute(
      'href',
      '/pedidos',
    )
  })

  it('shows a loading state while fetching the detail', async () => {
    let resolveDetail: (value: PedidoDetailResponse) => void = () => undefined
    mockedGetPedido.mockImplementationOnce(
      () =>
        new Promise<PedidoDetailResponse>((resolve) => {
          resolveDetail = resolve
        }),
    )
    renderAt()

    expect(screen.getByText('Cargando pedido...')).toBeInTheDocument()

    resolveDetail(detail)
    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
  })

  it.each([
    { status: 403, message: 'No tenés permisos para esta acción' },
    { status: 404, message: 'Recurso no encontrado' },
  ])(
    'shows an error alert with no order content for a $status response',
    async ({ status, message }) => {
      mockedGetPedido.mockRejectedValue(
        new ApiError({
          status,
          type: `urn:foodstore:error:${status}`,
          title: 'Error',
        }),
      )
      renderAt()

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.queryByRole('heading', { name: 'Pedido #15' })).not.toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
      expect(screen.queryByText('Milanesa')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Volver a mis pedidos/ })).toHaveAttribute(
        'href',
        '/pedidos',
      )
    },
  )

  it.each(['abc', '0', '-5', '1.5'])(
    'rejects the invalid order id %s without calling the API',
    async (invalidId) => {
      renderAt(`/pedidos/${invalidId}`)

      expect(screen.getByRole('alert')).toHaveTextContent('El número de pedido no es válido.')
      expect(screen.queryByRole('heading', { name: /Pedido #/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Volver a mis pedidos/ })).toHaveAttribute(
        'href',
        '/pedidos',
      )
      expect(mockedGetPedido).not.toHaveBeenCalled()
    },
  )

  it('shows payment status, amount, date and retry link after a rejected attempt', async () => {
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'MERCADOPAGO',
      pago: buildPayment('rejected', { mp_status_detail: 'cc_rejected_other_reason' }),
    })
    renderAt()

    await screen.findByRole('heading', { name: 'Pedido #15' })
    const section = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(section).getByText('Rechazado')).toBeInTheDocument()
    expect(within(section).getByText('cc_rejected_other_reason')).toBeInTheDocument()
    expect(within(section).getByText(price(2550))).toBeInTheDocument()
    expect(section.querySelector('time')).toHaveAttribute('dateTime', '2026-12-21T12:01:00Z')
    expect(within(section).getByRole('link', { name: 'Reintentar pago' })).toHaveAttribute(
      'href',
      '/pagar/15',
    )
  })

  it('shows "Pagar ahora" for a pending MercadoPago order without attempts', async () => {
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'MERCADOPAGO',
      pago: null,
    })
    renderAt()

    await screen.findByRole('heading', { name: 'Pedido #15' })
    const section = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(section).getByRole('link', { name: 'Pagar ahora' })).toHaveAttribute(
      'href',
      '/pagar/15',
    )
  })

  it('shows the approved payment state without a pay action', async () => {
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'CONFIRMADO',
      forma_pago_codigo: 'MERCADOPAGO',
      pago: buildPayment('approved', { mp_status_detail: 'accredited' }),
    })
    renderAt()

    await screen.findByRole('heading', { name: 'Pedido #15' })
    const section = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(section).getByText('Aprobado')).toBeInTheDocument()
    expect(within(section).getByText(price(2550))).toBeInTheDocument()
    expect(within(section).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows no card action for non-MercadoPago orders', async () => {
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'EFECTIVO',
      pago: null,
    })
    renderAt()

    await screen.findByRole('heading', { name: 'Pedido #15' })
    const section = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(section).queryByRole('link')).not.toBeInTheDocument()
  })

  it('allows the owning CLIENT to cancel a PENDIENTE order with a motive', async () => {
    useAuthStore
      .getState()
      .login(
        { accessToken: 'tok-1' },
        { id: 7, nombre: 'Ada', email: 'ada@example.com', roles: ['CLIENT'] },
      )
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'EFECTIVO',
      pago: null,
    })
    mockedAvanzarEstado.mockResolvedValue({
      id: 15,
      estado_codigo: 'CANCELADO',
      total: 2550,
      created_at: detail.created_at,
      updated_at: '2026-12-21T12:10:00Z',
    })
    const user = userEvent.setup()
    renderAt()

    await screen.findByRole('heading', { name: 'Pedido #15' })
    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await user.type(screen.getByLabelText('Motivo de cancelación'), 'Pedí por error')
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, {
        nuevo_estado: 'CANCELADO',
        motivo: 'Pedí por error',
      }),
    )
    useAuthStore.getState().logout()
  })

  it('hides cancel action for non-owners or non-PENDIENTE orders', async () => {
    useAuthStore
      .getState()
      .login(
        { accessToken: 'tok-2' },
        { id: 99, nombre: 'Other', email: 'other@example.com', roles: ['CLIENT'] },
      )
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'EFECTIVO',
      pago: null,
    })
    const { unmount } = renderAt()
    await screen.findByRole('heading', { name: 'Pedido #15' })
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    unmount()

    useAuthStore
      .getState()
      .login(
        { accessToken: 'tok-1' },
        { id: 7, nombre: 'Ada', email: 'ada@example.com', roles: ['CLIENT'] },
      )
    mockedGetPedido.mockResolvedValue({
      ...detail,
      estado_codigo: 'CONFIRMADO',
      forma_pago_codigo: 'EFECTIVO',
      pago: null,
    })
    renderAt()
    await screen.findByRole('heading', { name: 'Pedido #15' })
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    useAuthStore.getState().logout()
  })

  it('renders a visual progress bar for active orders and a cancelled alert for CANCELADO', async () => {
    const { unmount } = renderAt()

    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
    const progress = screen.getByRole('list', { name: 'Progreso del pedido' })
    expect(within(progress).getAllByRole('listitem')).toHaveLength(5)
    expect(progress.querySelector('[aria-current="step"]')).not.toBeNull()
    unmount()

    mockedGetPedido.mockResolvedValue({ ...detail, estado_codigo: 'CANCELADO' })
    renderAt()

    expect(await screen.findByRole('alert')).toHaveTextContent('Este pedido fue cancelado.')
    expect(screen.queryByRole('list', { name: 'Progreso del pedido' })).not.toBeInTheDocument()
  })
})
