import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  orderHistoryQueryKey,
  useAvanzarEstado,
  useOrderHistory,
} from './use-order-fsm'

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

const history = [
  {
    id: 1,
    pedido_id: 15,
    estado_desde: null,
    estado_nuevo: 'PENDIENTE' as const,
    usuario_id: 7,
    actor: 'Ada Lovelace',
    motivo: null,
    created_at: '2026-12-21T12:00:00Z',
  },
]

function buildWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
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

describe('order fsm hooks', () => {
  it('builds the history query key with the order id', () => {
    expect(orderHistoryQueryKey(15)).toEqual(['pedidos', 15, 'historial'])
  })

  it('loads the order history with the expected query key', async () => {
    mockedObtenerHistorial.mockResolvedValue(history)
    const { queryClient, wrapper } = buildWrapper()

    const { result } = renderHook(() => useOrderHistory(15), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedObtenerHistorial).toHaveBeenCalledWith(15)
    expect(result.current.data).toEqual(history)
    expect(queryClient.getQueryData(['pedidos', 15, 'historial'])).toEqual(history)
  })

  it('does not fetch history while the order id is null', () => {
    const { wrapper } = buildWrapper()

    const { result } = renderHook(() => useOrderHistory(null), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(mockedObtenerHistorial).not.toHaveBeenCalled()
  })

  it('advances the order state and invalidates the pedidos query prefix on success', async () => {
    mockedObtenerHistorial.mockResolvedValue(history)
    mockedAvanzarEstado.mockResolvedValue({
      id: 15,
      estado_codigo: 'EN_PREP',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    })
    const { queryClient, wrapper } = buildWrapper()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(
      () => ({ historyQuery: useOrderHistory(15), advance: useAvanzarEstado(15) }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.historyQuery.isSuccess).toBe(true))

    await act(async () => {
      await result.current.advance.mutateAsync({ nuevo_estado: 'EN_PREP' })
    })

    expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'EN_PREP' })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pedidos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'metricas'] })
    await waitFor(() => expect(result.current.advance.isSuccess).toBe(true))
    expect(result.current.advance.data?.estado_codigo).toBe('EN_PREP')
  })
})
