import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PagoResponse, PagoStatus } from '@/shared/api'

import { ApiError, crearPago, getPago } from '@/shared/api'

import {
  PAYMENT_POLLING_INTERVAL_MS,
  PAYMENT_POLLING_MAX_DURATION_MS,
  pagoQueryKey,
  paymentRefetchInterval,
  useCrearPago,
  usePago,
} from './use-payments'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getPago: vi.fn(),
    crearPago: vi.fn(),
  }
})

const mockedGetPago = vi.mocked(getPago)
const mockedCrearPago = vi.mocked(crearPago)

function pagoWith(status: PagoStatus): PagoResponse {
  return {
    id: 1,
    pedido_id: 15,
    mp_payment_id: 'ORD-1',
    mp_status: status,
    mp_status_detail: 'detail',
    external_reference: '15',
    monto: 2550,
    created_at: '2026-12-21T12:00:00Z',
    updated_at: '2026-12-21T12:01:00Z',
  }
}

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

afterEach(() => {
  vi.useRealTimers()
})

describe('payment query keys and polling interval', () => {
  it('builds the payment query key with the order id', () => {
    expect(pagoQueryKey(15)).toEqual(['pagos', 15])
  })

  it('polls only while active and polling is enabled', () => {
    expect(paymentRefetchInterval(true, 'pending')).toBe(PAYMENT_POLLING_INTERVAL_MS)
    expect(paymentRefetchInterval(true, 'in_process')).toBe(PAYMENT_POLLING_INTERVAL_MS)
    expect(paymentRefetchInterval(true, 'approved')).toBe(false)
    expect(paymentRefetchInterval(true, 'rejected')).toBe(false)
    expect(paymentRefetchInterval(true, 'cancelled')).toBe(false)
    expect(paymentRefetchInterval(true, undefined)).toBe(false)
    expect(paymentRefetchInterval(true, 'pending', 'error')).toBe(false)
    expect(
      paymentRefetchInterval(
        true,
        'pending',
        'error',
        new ApiError({ status: 404, type: 'urn:foodstore:error:not-found', title: 'Not Found' }),
      ),
    ).toBe(false)
    expect(
      paymentRefetchInterval(
        true,
        'pending',
        'error',
        new ApiError({
          status: 503,
          type: 'urn:foodstore:error:unavailable',
          title: 'Unavailable',
        }),
      ),
    ).toBe(PAYMENT_POLLING_INTERVAL_MS)
    expect(paymentRefetchInterval(true, 'pending', 'success', undefined, true)).toBe(false)
    expect(paymentRefetchInterval(false, 'pending')).toBe(false)
  })
})

describe('usePago', () => {
  it('loads the latest payment attempt for the order', async () => {
    const pending = pagoWith('pending')
    mockedGetPago.mockResolvedValue(pending)
    const { queryClient, wrapper } = buildWrapper()

    const { result } = renderHook(() => usePago(15), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetPago).toHaveBeenCalledWith(15, { signal: expect.any(AbortSignal) })
    expect(result.current.data).toEqual(pending)
    expect(queryClient.getQueryData(pagoQueryKey(15))).toEqual(pending)
  })

  it.each([null, 0, -3])('does not fetch when the id is invalid (%s)', (id) => {
    const { wrapper } = buildWrapper()

    const { result } = renderHook(() => usePago(id), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(mockedGetPago).not.toHaveBeenCalled()
  })

  it('polls while pending and stops after a terminal status', async () => {
    vi.useFakeTimers()
    mockedGetPago
      .mockResolvedValueOnce(pagoWith('pending'))
      .mockResolvedValueOnce(pagoWith('approved'))
      .mockResolvedValue(pagoWith('approved'))
    const { wrapper } = buildWrapper()

    const { result } = renderHook(() => usePago(15, { polling: true }), { wrapper })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.data?.mp_status).toBe('pending')
    expect(mockedGetPago).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_INTERVAL_MS)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(2)
    expect(result.current.data?.mp_status).toBe('approved')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_INTERVAL_MS * 2)
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(2)
  })

  it('stops polling after max duration and resumes when restartPolling is called', async () => {
    vi.useFakeTimers()
    mockedGetPago.mockResolvedValue(pagoWith('pending'))
    const { wrapper } = buildWrapper()

    const { result } = renderHook(
      () => usePago(15, { polling: true, maxDurationMs: PAYMENT_POLLING_INTERVAL_MS * 2 }),
      { wrapper },
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(1)
    expect(result.current.isPollingTimedOut).toBe(false)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_INTERVAL_MS * 2 + 100)
    })
    expect(result.current.isPollingTimedOut).toBe(true)
    const callsAtTimeout = mockedGetPago.mock.calls.length

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_MAX_DURATION_MS)
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(callsAtTimeout)

    await act(async () => {
      result.current.restartPolling()
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(result.current.isPollingTimedOut).toBe(false)
    expect(mockedGetPago.mock.calls.length).toBeGreaterThan(callsAtTimeout)
  })

  it('tolerates transient 5xx errors during active polling', async () => {
    vi.useFakeTimers()
    mockedGetPago
      .mockResolvedValueOnce(pagoWith('pending'))
      .mockRejectedValueOnce(
        new ApiError({
          status: 503,
          type: 'urn:foodstore:error:unavailable',
          title: 'Unavailable',
        }),
      )
      .mockResolvedValueOnce(pagoWith('approved'))
    const { wrapper } = buildWrapper()

    const { result } = renderHook(() => usePago(15, { polling: true }), { wrapper })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.data?.mp_status).toBe('pending')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_INTERVAL_MS)
      await Promise.resolve()
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PAYMENT_POLLING_INTERVAL_MS)
      await Promise.resolve()
      await Promise.resolve()
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(mockedGetPago).toHaveBeenCalledTimes(3)
    expect(result.current.data?.mp_status).toBe('approved')
  })
})

describe('useCrearPago', () => {
  it('creates the payment and invalidates payments, orders, products and metrics queries', async () => {
    const approved = pagoWith('approved')
    mockedCrearPago.mockResolvedValue(approved)
    const { queryClient, wrapper } = buildWrapper()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCrearPago(), { wrapper })
    const payload = {
      pedido_id: 15,
      card_token: 'card-token-abc',
      payment_method_id: 'master',
      installments: 1,
    }

    await act(async () => {
      await result.current.mutateAsync(payload)
    })

    expect(mockedCrearPago).toHaveBeenCalledWith(payload)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pagos', 15] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pedidos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'metricas'] })
  })
})
