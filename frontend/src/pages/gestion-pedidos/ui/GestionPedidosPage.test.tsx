import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import {
  ApiError,
  avanzarEstado,
  getPedido,
  getPedidos,
  obtenerHistorial,
  type HistorialEstadoPedido,
  type PedidoDetailResponse,
  type PedidoListResponse,
} from '@/shared/api'
import { formatOrderDate } from '@/features/order-visibility'
import { formatPrice } from '@/shared/lib'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'

import { GestionPedidosPage } from './GestionPedidosPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPedidos: vi.fn(),
    getPedido: vi.fn(),
    obtenerHistorial: vi.fn(),
    avanzarEstado: vi.fn(),
  }
})

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

const mockedGetPedidos = vi.mocked(getPedidos)
const mockedGetPedido = vi.mocked(getPedido)
const mockedObtenerHistorial = vi.mocked(obtenerHistorial)
const mockedAvanzarEstado = vi.mocked(avanzarEstado)
const initialState = useAuthStore.getInitialState()

const pendingEntry: HistorialEstadoPedido = {
  id: 1,
  pedido_id: 15,
  estado_desde: null,
  estado_nuevo: 'PENDIENTE',
  usuario_id: 7,
  actor: 'Pedido Tester',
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
  motivo: null,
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

const listResponse: PedidoListResponse = {
  items: [
    {
      id: 15,
      estado_codigo: 'CONFIRMADO',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      cantidad_items: 2,
      cliente_nombre: 'Ada Lovelace',
    },
    {
      id: 16,
      estado_codigo: 'PENDIENTE',
      total: 1200,
      created_at: '2026-12-20T12:00:00Z',
      cantidad_items: 1,
      cliente_nombre: 'Grace Hopper',
    },
  ],
  total: 12,
  skip: 0,
  limit: 10,
}

function buildDetail(estado: 'CONFIRMADO' | 'EN_PREP'): PedidoDetailResponse {
  const historial =
    estado === 'CONFIRMADO'
      ? [pendingEntry, confirmedEntry]
      : [pendingEntry, confirmedEntry, enPrepEntry]

  return {
    id: 15,
    estado_codigo: estado,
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
    historial,
    subtotal: 2500,
    costo_envio: 50,
    total: 2550,
    pago: null,
    created_at: '2026-12-21T12:00:00Z',
    updated_at: '2026-12-21T12:02:00Z',
  }
}

const confirmedDetail = buildDetail('CONFIRMADO')
const enPrepDetail = buildDetail('EN_PREP')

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

const updatedListResponse: PedidoListResponse = {
  ...listResponse,
  items: listResponse.items.map((pedido) =>
    pedido.id === 15 ? { ...pedido, estado_codigo: 'EN_PREP' } : pedido,
  ),
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <GestionPedidosPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function signInWith(roles: Role[]) {
  useAuthStore.setState({
    accessToken: 'access-token',
    user: { id: 10, nombre: 'Gestor', email: 'gestor@example.com', roles },
  })
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  signInWith(['PEDIDOS'])
  mockedGetPedidos.mockReset()
  mockedGetPedido.mockReset()
  mockedObtenerHistorial.mockReset()
  mockedAvanzarEstado.mockReset()
  mockedGetPedidos.mockResolvedValue(listResponse)
  mockedGetPedido.mockResolvedValue(confirmedDetail)
  mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry])
})

async function selectOrder15(actor: ReturnType<typeof userEvent.setup>) {
  await screen.findByText('Ada Lovelace')
  await actor.click(screen.getByRole('button', { name: 'Ver detalle del pedido #15' }))
}

describe('GestionPedidosPage', () => {
  it('renders the management table with order number, date, client, state, total and item count', async () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Panel de Pedidos' })).toBeInTheDocument()
    const row = (await screen.findByText('Ada Lovelace')).closest('tr')
    expect(row).not.toBeNull()

    expect(within(row as HTMLTableRowElement).getByText('#15')).toBeInTheDocument()
    expect(
      within(row as HTMLTableRowElement).getByText(formatOrderDate('2026-12-21T12:00:00Z')),
    ).toBeInTheDocument()
    expect(within(row as HTMLTableRowElement).getByText('Confirmado')).toBeInTheDocument()
    expect(within(row as HTMLTableRowElement).getByText('2')).toBeInTheDocument()
    expect(within(row as HTMLTableRowElement).getByText(price(2550))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido #15' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido #16' })).toBeInTheDocument()
    expect(screen.getByText('Total: 12 pedidos')).toBeInTheDocument()
    expect(mockedGetPedidos).toHaveBeenCalledWith(
      { skip: 0, limit: 10 },
      { signal: expect.any(AbortSignal) },
    )
  })

  it('sends state, date range and search filters and trims the search term', async () => {
    const actor = userEvent.setup()
    renderPage()
    await screen.findByText('Ada Lovelace')

    await chooseSelectOption(actor, screen.getByLabelText('Estado'), 'Confirmado')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'CONFIRMADO',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } })
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'CONFIRMADO',
          desde: '2026-12-01',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-21' } })
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'CONFIRMADO',
          desde: '2026-12-01',
          hasta: '2026-12-21',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await actor.type(screen.getByLabelText('Buscar pedido o cliente'), '  Ada  ')
    await waitFor(
      () =>
        expect(mockedGetPedidos).toHaveBeenLastCalledWith(
          {
            skip: 0,
            limit: 10,
            estado: 'CONFIRMADO',
            desde: '2026-12-01',
            hasta: '2026-12-21',
            busqueda: 'Ada',
          },
          { signal: expect.any(AbortSignal) },
        ),
      { timeout: 2000 },
    )
  })

  it('paginates forward and backward and resets the page when filters change', async () => {
    const actor = userEvent.setup()
    renderPage()
    await screen.findByText('Ada Lovelace')

    const anterior = screen.getByRole('button', { name: 'Anterior' })
    const siguiente = screen.getByRole('button', { name: 'Siguiente' })
    expect(anterior).toBeDisabled()
    expect(siguiente).toBeEnabled()

    await actor.click(siguiente)
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(mockedGetPedidos).toHaveBeenLastCalledWith(
      { skip: 10, limit: 10 },
      { signal: expect.any(AbortSignal) },
    )

    await actor.click(screen.getByRole('button', { name: 'Anterior' }))
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await chooseSelectOption(actor, screen.getByLabelText('Estado'), 'Pendiente')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'PENDIENTE',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('shows loading and empty states for the list', async () => {
    let resolveList: (value: PedidoListResponse) => void = () => undefined
    mockedGetPedidos.mockReset()
    mockedGetPedidos.mockImplementationOnce(
      () =>
        new Promise<PedidoListResponse>((resolve) => {
          resolveList = resolve
        }),
    )
    const { unmount } = renderPage()

    expect(screen.getByText('Cargando pedidos...')).toBeInTheDocument()
    resolveList({ items: [], total: 0, skip: 0, limit: 10 })
    expect(await screen.findByText('No hay pedidos para mostrar.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    unmount()

    mockedGetPedidos.mockReset()
    mockedGetPedidos.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 })
    renderPage()
    expect(await screen.findByText('No hay pedidos para mostrar.')).toBeInTheDocument()
  })

  it('shows an error alert when the list request fails', async () => {
    mockedGetPedidos.mockReset()
    mockedGetPedidos.mockRejectedValue(
      new ApiError({
        status: 500,
        type: 'urn:foodstore:error:internal',
        title: 'Internal Server Error',
      }),
    )
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Error interno, intentá de nuevo más tarde',
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows a loading state while fetching the selected order detail', async () => {
    const actor = userEvent.setup()
    let resolveDetail: (value: PedidoDetailResponse) => void = () => undefined
    mockedGetPedido.mockReset()
    mockedGetPedido.mockImplementationOnce(
      () =>
        new Promise<PedidoDetailResponse>((resolve) => {
          resolveDetail = resolve
        }),
    )
    renderPage()

    await selectOrder15(actor)

    expect(screen.getByText('Cargando pedido...')).toBeInTheDocument()
    expect(mockedGetPedido).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })

    resolveDetail(confirmedDetail)
    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
  })

  it('shows an error alert when the selected order detail fails', async () => {
    const actor = userEvent.setup()
    mockedGetPedido.mockReset()
    mockedGetPedido.mockRejectedValue(
      new ApiError({
        status: 404,
        type: 'urn:foodstore:error:not-found',
        title: 'Not Found',
        detail: 'Order not found.',
      }),
    )
    renderPage()

    await selectOrder15(actor)

    expect(await screen.findByRole('alert')).toHaveTextContent('Recurso no encontrado')
    expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Iniciar preparación' })).not.toBeInTheDocument()
  })

  it('renders the selected order detail, FSM actions and history timeline', async () => {
    const actor = userEvent.setup()
    renderPage()

    await selectOrder15(actor)

    expect(mockedGetPedido).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()

    const region = screen.getByRole('region', { name: 'Detalle del pedido seleccionado' })
    expect(within(region).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(region).getByText('ada@example.com')).toBeInTheDocument()
    expect(within(region).getByText('Milanesa')).toBeInTheDocument()
    expect(within(region).getByText('Exclusiones: Cebolla')).toBeInTheDocument()
    expect(
      within(region).getByText('Av. Siempre Viva 742, 2B, Springfield (1234)'),
    ).toBeInTheDocument()
    expect(within(region).getByText('Efectivo')).toBeInTheDocument()
    expect(within(region).getByText('Notas: Tocar timbre')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Iniciar preparación' })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()

    const list = within(region).getByRole('list', { name: 'Historial de estados' })
    const entries = within(list).getAllByRole('listitem')
    expect(entries).toHaveLength(2)
    expect(entries[0]).toHaveTextContent('Inicio → Pendiente')
    expect(entries[1]).toHaveTextContent('Pendiente → Confirmado')
    expect(entries[1]).toHaveTextContent('Actor: SISTEMA')
  })

  it('renders an empty timeline when the order detail has no history entries', async () => {
    const actor = userEvent.setup()
    mockedGetPedido.mockResolvedValue({ ...confirmedDetail, historial: [] })
    renderPage()

    await selectOrder15(actor)

    const region = screen.getByRole('region', { name: 'Detalle del pedido seleccionado' })
    expect(
      await within(region).findByText('No hay cambios de estado registrados.'),
    ).toBeInTheDocument()
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()
    expect(within(region).getByText('Milanesa')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Iniciar preparación' })).toBeInTheDocument()
  })

  it('shows cancel for ADMIN but not for PEDIDOS on an EN_PREP order', async () => {
    const actor = userEvent.setup()
    mockedGetPedido.mockResolvedValue(enPrepDetail)
    mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry, enPrepEntry])
    const { unmount } = renderPage()

    await selectOrder15(actor)
    expect(await screen.findByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    unmount()

    localStorage.clear()
    useAuthStore.setState(initialState, true)
    signInWith(['ADMIN'])
    mockedGetPedido.mockResolvedValue(enPrepDetail)
    mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry, enPrepEntry])
    renderPage()

    await selectOrder15(actor)
    expect(await screen.findByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
  })

  it('refreshes the list, detail and timeline after a successful transition', async () => {
    const actor = userEvent.setup()
    mockedGetPedidos
      .mockReset()
      .mockResolvedValueOnce(listResponse)
      .mockResolvedValueOnce(updatedListResponse)
    mockedGetPedido
      .mockReset()
      .mockResolvedValueOnce(confirmedDetail)
      .mockResolvedValueOnce(enPrepDetail)
    mockedObtenerHistorial
      .mockReset()
      .mockResolvedValueOnce([pendingEntry, confirmedEntry])
      .mockResolvedValueOnce([pendingEntry, confirmedEntry, enPrepEntry])
    mockedAvanzarEstado.mockResolvedValue({
      id: 15,
      estado_codigo: 'EN_PREP',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:02:00Z',
    })
    renderPage()

    await selectOrder15(actor)
    const region = await screen.findByRole('region', {
      name: 'Detalle del pedido seleccionado',
    })
    await within(region).findByRole('button', { name: 'Iniciar preparación' })

    await actor.click(within(region).getByRole('button', { name: 'Iniciar preparación' }))
    expect(
      await screen.findByRole('heading', { name: 'Confirmar cambio a En preparación' }),
    ).toBeInTheDocument()
    await actor.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'EN_PREP' }),
    )
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Detalle del pedido seleccionado' })).getByRole(
          'button',
          { name: 'Marcar en camino' },
        ),
      ).toBeInTheDocument(),
    )

    const updatedRegion = screen.getByRole('region', {
      name: 'Detalle del pedido seleccionado',
    })
    expect(within(updatedRegion).getByText('En preparación')).toBeInTheDocument()
    const timeline = within(updatedRegion).getByRole('list', { name: 'Historial de estados' })
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(3)
    expect(within(timeline).getByText('Confirmado → En preparación')).toBeInTheDocument()

    const table = screen.getByRole('table')
    const row = within(table).getByText('Ada Lovelace').closest('tr')
    expect(within(row as HTMLTableRowElement).getByText('En preparación')).toBeInTheDocument()

    await waitFor(() => expect(mockedGetPedidos).toHaveBeenCalledTimes(2))
    expect(mockedGetPedido).toHaveBeenCalledTimes(2)
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()
  })

  it('shows the latest payment status in the management detail without a pay action', async () => {
    mockedGetPedido.mockResolvedValue({
      ...confirmedDetail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'MERCADOPAGO',
      pago: buildPayment('rejected', { mp_status_detail: 'cc_rejected_other_reason' }),
    })
    const actor = userEvent.setup()
    renderPage()

    await selectOrder15(actor)
    await screen.findByRole('heading', { name: 'Pedido #15' })
    const region = screen.getByRole('region', { name: 'Detalle del pedido seleccionado' })
    const paymentSection = within(region).getByRole('region', { name: 'Estado del pago' })
    expect(within(paymentSection).getByText('Rechazado')).toBeInTheDocument()
    expect(within(paymentSection).getByText('cc_rejected_other_reason')).toBeInTheDocument()
    expect(within(paymentSection).getByText(price(2550))).toBeInTheDocument()
    expect(paymentSection.querySelector('time')).toHaveAttribute('dateTime', '2026-12-21T12:01:00Z')
    expect(within(paymentSection).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows the approved payment state in the management detail', async () => {
    mockedGetPedido.mockResolvedValue({
      ...confirmedDetail,
      forma_pago_codigo: 'MERCADOPAGO',
      pago: buildPayment('approved', { mp_status_detail: 'accredited' }),
    })
    const actor = userEvent.setup()
    renderPage()

    await selectOrder15(actor)
    await screen.findByRole('heading', { name: 'Pedido #15' })
    const paymentSection = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(paymentSection).getByText('Aprobado')).toBeInTheDocument()
    expect(within(paymentSection).getByText(price(2550))).toBeInTheDocument()
    expect(within(paymentSection).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows no card action for non-MercadoPago management details', async () => {
    const actor = userEvent.setup()
    renderPage()

    await selectOrder15(actor)
    await screen.findByRole('heading', { name: 'Pedido #15' })
    const paymentSection = screen.getByRole('region', { name: 'Estado del pago' })
    expect(within(paymentSection).getByText('Todavía no hay intentos de pago.')).toBeInTheDocument()
    expect(within(paymentSection).queryByRole('link')).not.toBeInTheDocument()
  })

  it('offers manual confirmation for PENDIENTE EFECTIVO orders and hides it for MERCADOPAGO', async () => {
    mockedGetPedido.mockResolvedValue({
      ...confirmedDetail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'EFECTIVO',
      pago: null,
    })
    const actor = userEvent.setup()
    const { unmount } = renderPage()

    await selectOrder15(actor)
    const region = await screen.findByRole('region', { name: 'Detalle del pedido seleccionado' })
    expect(
      await within(region).findByRole('button', { name: 'Confirmar pedido' }),
    ).toBeInTheDocument()
    unmount()

    mockedGetPedido.mockResolvedValue({
      ...confirmedDetail,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'MERCADOPAGO',
      pago: null,
    })
    renderPage()
    await selectOrder15(actor)
    const mpRegion = await screen.findByRole('region', { name: 'Detalle del pedido seleccionado' })
    await within(mpRegion).findByRole('heading', { name: 'Pedido #15' })
    expect(
      within(mpRegion).queryByRole('button', { name: 'Confirmar pedido' }),
    ).not.toBeInTheDocument()
  })

  it('does not fetch pedidos when desde is after hasta', async () => {
    renderPage()
    await screen.findByText('#15')

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-25' } })
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        expect.objectContaining({ desde: '2026-12-25' }),
        { signal: expect.any(AbortSignal) },
      ),
    )
    mockedGetPedidos.mockClear()

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-20' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('El rango de fechas no es válido.')
    expect(mockedGetPedidos).not.toHaveBeenCalled()
  })

  it('syncs state underline tabs with the Estado select and resets skip to 0', async () => {
    const actor = userEvent.setup()
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )

    const tab = screen.getByRole('tab', { name: 'En preparación' })
    await actor.click(tab)

    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Estado')).toHaveAttribute('data-value', 'EN_PREP')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'EN_PREP',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('highlights the selected order row and closes the detail panel', async () => {
    const actor = userEvent.setup()
    renderPage()

    await selectOrder15(actor)
    await screen.findByRole('heading', { name: 'Pedido #15' })

    const selectedRow = within(screen.getByRole('table')).getByText('Ada Lovelace').closest('tr')
    expect(selectedRow).toHaveAttribute('data-selected', 'true')

    await actor.click(screen.getByRole('button', { name: 'Cerrar detalle' }))
    expect(
      screen.queryByRole('region', { name: 'Detalle del pedido seleccionado' }),
    ).not.toBeInTheDocument()
    expect(selectedRow).not.toHaveAttribute('data-selected')
  })

  it('clears all active filters when clicking Limpiar filtros', async () => {
    const actor = userEvent.setup()
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('tab', { name: 'Confirmado' }))
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } })
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          estado: 'CONFIRMADO',
          desde: '2026-12-01',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await actor.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(screen.getByLabelText('Estado')).toHaveAttribute('data-value', '')
    expect(screen.getByLabelText('Desde')).toHaveValue('')
    expect(screen.getByRole('tab', { name: 'Todos' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })
})
