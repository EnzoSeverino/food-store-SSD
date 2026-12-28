import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PedidoDetailResponse, PedidoListResponse } from '@/shared/api'

import {
  pedidoDetailQueryKey,
  pedidosListQueryKey,
  usePedidoDetail,
  usePedidos,
} from './use-orders'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPedidos: vi.fn(),
    getPedido: vi.fn(),
  }
})

import { getPedido, getPedidos } from '@/shared/api'

const mockedGetPedidos = vi.mocked(getPedidos)
const mockedGetPedido = vi.mocked(getPedido)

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
  ],
  total: 1,
  skip: 0,
  limit: 10,
}

const detailResponse: PedidoDetailResponse = {
  id: 15,
  estado_codigo: 'EN_PREP',
  forma_pago_codigo: 'EFECTIVO',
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
}

function buildWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 } },
  })
  return {
    queryClient,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('order visibility query keys', () => {
  it('builds the list query key with the params', () => {
    const params = { skip: 0, limit: 10, estado: 'CONFIRMADO' as const }

    expect(pedidosListQueryKey(params)).toEqual(['pedidos', 'list', params])
  })

  it('builds the detail query key with the order id', () => {
    expect(pedidoDetailQueryKey(15)).toEqual(['pedidos', 'detail', 15])
  })
})

describe('order visibility hooks', () => {
  it('loads the order list with the expected params and query key', async () => {
    mockedGetPedidos.mockResolvedValue(listResponse)
    const { queryClient, wrapper } = buildWrapper()
    const params = { skip: 0, limit: 10, estado: 'CONFIRMADO' as const }

    const { result } = renderHook(() => usePedidos(params), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetPedidos).toHaveBeenCalledWith(params, { signal: expect.any(AbortSignal) })
    expect(result.current.data).toEqual(listResponse)
    expect(queryClient.getQueryData(pedidosListQueryKey(params))).toEqual(listResponse)
  })

  it('keeps the previous list data while loading the next page', async () => {
    mockedGetPedidos
      .mockResolvedValueOnce(listResponse)
      .mockImplementationOnce(() => new Promise<PedidoListResponse>(() => undefined))
    const { wrapper } = buildWrapper()

    const { result, rerender } = renderHook(({ params }) => usePedidos(params), {
      wrapper,
      initialProps: { params: { skip: 0, limit: 10 } },
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    rerender({ params: { skip: 10, limit: 10 } })

    expect(result.current.data).toEqual(listResponse)
    expect(result.current.isFetching).toBe(true)
  })

  it('loads the order detail with the expected query key', async () => {
    mockedGetPedido.mockResolvedValue(detailResponse)
    const { queryClient, wrapper } = buildWrapper()

    const { result } = renderHook(() => usePedidoDetail(15), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetPedido).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })
    expect(result.current.data).toEqual(detailResponse)
    expect(queryClient.getQueryData(pedidoDetailQueryKey(15))).toEqual(detailResponse)
  })

  it.each([null, 0, -3])('does not fetch detail while the id is invalid (%s)', (id) => {
    const { wrapper } = buildWrapper()

    const { result } = renderHook(() => usePedidoDetail(id), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(mockedGetPedido).not.toHaveBeenCalled()
  })
})
