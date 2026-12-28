import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { formatOrderDate } from '@/features/order-visibility'
import { ApiError, getPedidos, type PedidoListResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { PedidosPage } from './PedidosPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPedidos: vi.fn(),
  }
})

function price(value: number): string {
  return formatPrice(value).replace(/[\u00a0\u202f]/g, ' ')
}

const mockedGetPedidos = vi.mocked(getPedidos)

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
      cliente_nombre: 'Ada Lovelace',
    },
  ],
  total: 12,
  skip: 0,
  limit: 10,
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PedidosPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetPedidos.mockResolvedValue(listResponse)
})

describe('PedidosPage', () => {
  it('renders the client orders with order number link, date, state, total and item count', async () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Mis pedidos' })).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: 'Pedido #15' })
    expect(link).toHaveAttribute('href', '/pedidos/15')

    const row = link.closest('tr')
    expect(row).not.toBeNull()
    expect(within(row as HTMLTableRowElement).getByText('Confirmado')).toBeInTheDocument()
    expect(
      within(row as HTMLTableRowElement).getByText(formatOrderDate('2026-12-21T12:00:00Z')),
    ).toBeInTheDocument()
    expect(within(row as HTMLTableRowElement).getByText('2')).toBeInTheDocument()
    expect(within(row as HTMLTableRowElement).getByText(price(2550))).toBeInTheDocument()
    expect(screen.getByText('Total: 12 pedidos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pedido #16' })).toHaveAttribute('href', '/pedidos/16')
  })

  it('filters by state and resets pagination when the filter changes', async () => {
    const actor = userEvent.setup()
    mockedGetPedidos.mockResolvedValue({ ...listResponse, skip: 10 })
    renderPage()

    await screen.findByRole('link', { name: 'Pedido #15' })
    expect(mockedGetPedidos).toHaveBeenCalledWith(
      { skip: 0, limit: 10, solo_propios: true },
      { signal: expect.any(AbortSignal) },
    )

    const select = screen.getByLabelText('Estado')
    expect(select).toHaveAttribute('data-value', '')
    await actor.click(select)
    const listbox = await screen.findByRole('listbox')
    expect(within(listbox).getByRole('option', { name: 'Todos' })).toBeInTheDocument()
    expect(within(listbox).getByRole('option', { name: 'En preparación' })).toBeInTheDocument()
    await actor.keyboard('{Escape}')

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10, solo_propios: true },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await chooseSelectOption(actor, select, 'Confirmado')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          solo_propios: true,
          estado: 'CONFIRMADO',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await chooseSelectOption(actor, select, 'Todos')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10, solo_propios: true },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('syncs underline state tabs with the estado select', async () => {
    const actor = userEvent.setup()
    renderPage()

    await screen.findByRole('link', { name: 'Pedido #15' })

    const todosTab = screen.getByRole('tab', { name: 'Todos' })
    const confirmadoTab = screen.getByRole('tab', { name: 'Confirmado' })
    const select = screen.getByLabelText('Estado')

    expect(todosTab).toHaveAttribute('aria-selected', 'true')
    expect(confirmadoTab).toHaveAttribute('aria-selected', 'false')

    await actor.click(confirmadoTab)

    expect(confirmadoTab).toHaveAttribute('aria-selected', 'true')
    expect(select).toHaveAttribute('data-value', 'CONFIRMADO')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          solo_propios: true,
          estado: 'CONFIRMADO',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await actor.click(todosTab)
    expect(todosTab).toHaveAttribute('aria-selected', 'true')
    expect(select).toHaveAttribute('data-value', '')
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10, solo_propios: true },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('paginates forward and backward with disabled boundary states', async () => {
    const actor = userEvent.setup()
    renderPage()

    await screen.findByRole('link', { name: 'Pedido #15' })
    const anterior = screen.getByRole('button', { name: 'Anterior' })
    const siguiente = screen.getByRole('button', { name: 'Siguiente' })
    expect(anterior).toBeDisabled()
    expect(siguiente).toBeEnabled()

    await actor.click(siguiente)
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10, solo_propios: true },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

    await actor.click(screen.getByRole('button', { name: 'Anterior' }))
    await waitFor(() =>
      expect(mockedGetPedidos).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10, solo_propios: true },
        { signal: expect.any(AbortSignal) },
      ),
    )
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()
  })

  it('shows a loading state while fetching orders', async () => {
    let resolveOrders: (value: PedidoListResponse) => void = () => undefined
    mockedGetPedidos.mockImplementationOnce(
      () =>
        new Promise<PedidoListResponse>((resolve) => {
          resolveOrders = resolve
        }),
    )
    renderPage()

    expect(screen.getByText('Cargando pedidos...')).toBeInTheDocument()

    resolveOrders(listResponse)
    expect(await screen.findByRole('link', { name: 'Pedido #15' })).toBeInTheDocument()
  })

  it('shows an explicit empty state when there are no orders', async () => {
    mockedGetPedidos.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 })
    renderPage()

    expect(await screen.findByText('No hay pedidos para mostrar.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('Total: 0 pedidos')).toBeInTheDocument()
  })

  it('shows an error alert instead of the table when the list request fails', async () => {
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
    expect(screen.queryByText('No hay pedidos para mostrar.')).not.toBeInTheDocument()
  })
})
