import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAvanzarEstado } from './use-order-fsm'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    avanzarEstado: vi.fn(),
  }
})

import { avanzarEstado } from '@/shared/api'

const mockedAvanzarEstado = vi.mocked(avanzarEstado)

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
  it('advances the order state and invalidates pedidos, productos and metricas on success', async () => {
    mockedAvanzarEstado.mockResolvedValue({
      id: 15,
      estado_codigo: 'EN_PREP',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    })
    const { queryClient, wrapper } = buildWrapper()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useAvanzarEstado(15), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ nuevo_estado: 'EN_PREP' })
    })

    expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'EN_PREP' })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pedidos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'metricas'] })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.estado_codigo).toBe('EN_PREP')
  })
})
