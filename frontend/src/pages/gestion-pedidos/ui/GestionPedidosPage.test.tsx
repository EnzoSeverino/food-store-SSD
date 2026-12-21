import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, type HistorialEstadoPedido } from '@/shared/api'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'

import { GestionPedidosPage } from './GestionPedidosPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    obtenerHistorial: vi.fn(),
    avanzarEstado: vi.fn(),
  }
})

import { avanzarEstado, obtenerHistorial } from '@/shared/api'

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
    refreshToken: 'refresh-token',
    user: { id: 10, nombre: 'Gestor', email: 'gestor@example.com', roles },
  })
}

async function searchOrder(value: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Número de pedido'), value)
  await user.click(screen.getByRole('button', { name: 'Buscar' }))
  return user
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  signInWith(['PEDIDOS'])
  vi.clearAllMocks()
})

describe('GestionPedidosPage', () => {
  it('validates the order number lookup before sending a request', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByText('Ingresá un número de pedido válido.')).toBeInTheDocument()
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Número de pedido'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(screen.getByText('Ingresá un número de pedido válido.')).toBeInTheDocument()
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Número de pedido'))
    await user.type(screen.getByLabelText('Número de pedido'), '0')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()
  })

  it('shows a loading state while fetching the order history', async () => {
    let resolveHistory: (value: HistorialEstadoPedido[]) => void = () => undefined
    mockedObtenerHistorial.mockImplementation(
      () =>
        new Promise<HistorialEstadoPedido[]>((resolve) => {
          resolveHistory = resolve
        }),
    )
    renderPage()

    await searchOrder('15')

    expect(screen.getByText('Cargando pedido...')).toBeInTheDocument()
    expect(mockedObtenerHistorial).toHaveBeenCalledWith(15)

    resolveHistory([pendingEntry])
    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
  })

  it('shows an error alert when the order lookup fails', async () => {
    mockedObtenerHistorial.mockRejectedValue(
      new ApiError({
        status: 404,
        type: 'urn:foodstore:error:not-found',
        title: 'Not Found',
        detail: 'Order not found.',
      }),
    )
    renderPage()

    await searchOrder('99')

    expect(await screen.findByRole('alert')).toHaveTextContent('Recurso no encontrado')
    expect(screen.queryByRole('list', { name: 'Historial de estados' })).not.toBeInTheDocument()
  })

  it('renders the current state, FSM actions and the history timeline after lookup', async () => {
    mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry])
    renderPage()

    await searchOrder('15')

    expect(await screen.findByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar preparación' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()

    const list = screen.getByRole('list', { name: 'Historial de estados' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Inicio → Pendiente')
    expect(items[1]).toHaveTextContent('Pendiente → Confirmado')
    expect(items[1]).toHaveTextContent('Actor: SISTEMA')
  })

  it('shows cancel for ADMIN but not for PEDIDOS on an EN_PREP order', async () => {
    mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry, enPrepEntry])
    const { unmount } = renderPage()

    await searchOrder('15')
    expect(await screen.findByText('En preparación')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    unmount()

    localStorage.clear()
    useAuthStore.setState(initialState, true)
    signInWith(['ADMIN'])
    mockedObtenerHistorial.mockResolvedValue([pendingEntry, confirmedEntry, enPrepEntry])
    renderPage()

    await searchOrder('15')
    expect(await screen.findByText('En preparación')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
  })

  it('refreshes the state and timeline after a successful transition', async () => {
    mockedObtenerHistorial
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

    const user = await searchOrder('15')
    await screen.findByRole('button', { name: 'Iniciar preparación' })

    await user.click(screen.getByRole('button', { name: 'Iniciar preparación' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'EN_PREP' }),
    )
    await waitFor(() => expect(screen.getByText('En preparación')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Historial de estados' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getByText('Confirmado → En preparación')).toBeInTheDocument()
  })
})
