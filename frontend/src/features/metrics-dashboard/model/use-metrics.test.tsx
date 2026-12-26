import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getMetricasResumen: vi.fn(),
    getMetricasVentas: vi.fn(),
    getMetricasProductosTop: vi.fn(),
    getMetricasPedidosPorEstado: vi.fn(),
  }
})

import {
  getMetricasPedidosPorEstado,
  getMetricasProductosTop,
  getMetricasResumen,
  getMetricasVentas,
  type MetricPedidosPorEstadoResponse,
  type MetricProductosTopResponse,
  type MetricResumen,
  type MetricVentasResponse,
} from '@/shared/api'

import {
  METRICAS_QUERY_KEY,
  metricasPedidosPorEstadoQueryKey,
  metricasProductosTopQueryKey,
  metricasResumenQueryKey,
  metricasVentasQueryKey,
  useMetricasPedidosPorEstado,
  useMetricasProductosTop,
  useMetricasResumen,
  useMetricasVentas,
} from './use-metrics'

const mockedResumen = vi.mocked(getMetricasResumen)
const mockedVentas = vi.mocked(getMetricasVentas)
const mockedRanking = vi.mocked(getMetricasProductosTop)
const mockedDistribucion = vi.mocked(getMetricasPedidosPorEstado)

const resumen: MetricResumen = {
  desde: '2026-01-01',
  hasta: '2026-01-31',
  total_ventas: 599.5,
  cantidad_pedidos: 2,
  usuarios_registrados: 2,
  pedidos_por_estado: [{ estado_codigo: 'PENDIENTE', cantidad: 1 }],
  productos_top: [],
}

const otherResumen: MetricResumen = { ...resumen, total_ventas: 100 }

const ventas: MetricVentasResponse = {
  granularidad: 'semana',
  desde: '2026-01-01',
  hasta: '2026-01-31',
  puntos: [{ periodo: '2025-12-29', monto_total: 150, cantidad_pedidos: 2 }],
}

const ranking: MetricProductosTopResponse = {
  top: 5,
  desde: null,
  hasta: null,
  items: [
    {
      producto_id: 7,
      nombre: 'Milanesa',
      cantidad_vendida: 3,
      ingreso_total: 450,
    },
  ],
}

const distribucion: MetricPedidosPorEstadoResponse = {
  desde: null,
  hasta: null,
  total: 1,
  items: [{ estado_codigo: 'ENTREGADO', cantidad: 1 }],
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 } },
  })

  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  return { queryClient, Wrapper }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('metrics query keys', () => {
  it('builds every key under the admin metricas prefix with its params', () => {
    const range = { desde: '2026-01-01', hasta: '2026-01-31' }

    expect(METRICAS_QUERY_KEY).toEqual(['admin', 'metricas'])
    expect(metricasResumenQueryKey(range)).toEqual(['admin', 'metricas', 'resumen', range])
    expect(metricasVentasQueryKey({ ...range, granularidad: 'semana' })).toEqual([
      'admin',
      'metricas',
      'ventas',
      { ...range, granularidad: 'semana' },
    ])
    expect(metricasProductosTopQueryKey({ ...range, top: 10 })).toEqual([
      'admin',
      'metricas',
      'productos-top',
      { ...range, top: 10 },
    ])
    expect(metricasPedidosPorEstadoQueryKey(range)).toEqual([
      'admin',
      'metricas',
      'pedidos-por-estado',
      range,
    ])
  })
})

describe('metrics hooks', () => {
  it('fetches the summary with its range params and caches it under its key', async () => {
    const params = { desde: '2026-01-01', hasta: '2026-01-31' }
    mockedResumen.mockResolvedValue(resumen)
    const { queryClient, Wrapper } = setup()

    const { result } = renderHook(() => useMetricasResumen(params), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedResumen).toHaveBeenCalledWith(params)
    expect(result.current.data).toEqual(resumen)
    expect(queryClient.getQueryData(metricasResumenQueryKey(params))).toEqual(resumen)
  })

  it('fetches sales evolution with granularity params', async () => {
    const params = { granularidad: 'semana' as const, desde: '2026-01-01' }
    mockedVentas.mockResolvedValue(ventas)
    const { queryClient, Wrapper } = setup()

    const { result } = renderHook(() => useMetricasVentas(params), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedVentas).toHaveBeenCalledWith(params)
    expect(result.current.data).toEqual(ventas)
    expect(queryClient.getQueryData(metricasVentasQueryKey(params))).toEqual(ventas)
  })

  it('fetches the top products ranking with the top param', async () => {
    const params = { top: 5, hasta: '2026-01-31' }
    mockedRanking.mockResolvedValue(ranking)
    const { queryClient, Wrapper } = setup()

    const { result } = renderHook(() => useMetricasProductosTop(params), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedRanking).toHaveBeenCalledWith(params)
    expect(result.current.data).toEqual(ranking)
    expect(queryClient.getQueryData(metricasProductosTopQueryKey(params))).toEqual(ranking)
  })

  it('fetches the orders by state distribution with range params', async () => {
    const params = { desde: '2026-01-01' }
    mockedDistribucion.mockResolvedValue(distribucion)
    const { queryClient, Wrapper } = setup()

    const { result } = renderHook(() => useMetricasPedidosPorEstado(params), {
      wrapper: Wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedDistribucion).toHaveBeenCalledWith(params)
    expect(result.current.data).toEqual(distribucion)
    expect(queryClient.getQueryData(metricasPedidosPorEstadoQueryKey(params))).toEqual(
      distribucion,
    )
  })

  it('does not call the API when enabled is false', () => {
    const { Wrapper } = setup()

    const { result } = renderHook(
      () => ({
        resumen: useMetricasResumen({ desde: '2026-01-01' }, { enabled: false }),
        ventas: useMetricasVentas({ granularidad: 'dia' }, { enabled: false }),
        ranking: useMetricasProductosTop({ top: 10 }, { enabled: false }),
        distribucion: useMetricasPedidosPorEstado({}, { enabled: false }),
      }),
      { wrapper: Wrapper },
    )

    expect(result.current.resumen.fetchStatus).toBe('idle')
    expect(result.current.ventas.fetchStatus).toBe('idle')
    expect(result.current.ranking.fetchStatus).toBe('idle')
    expect(result.current.distribucion.fetchStatus).toBe('idle')
    expect(mockedResumen).not.toHaveBeenCalled()
    expect(mockedVentas).not.toHaveBeenCalled()
    expect(mockedRanking).not.toHaveBeenCalled()
    expect(mockedDistribucion).not.toHaveBeenCalled()
  })

  it('keeps previous data while refetching after params change', async () => {
    mockedResumen.mockResolvedValueOnce(resumen)
    const { Wrapper } = setup()

    const { result, rerender } = renderHook(
      ({ params }: { params: { desde: string } }) => useMetricasResumen(params),
      { initialProps: { params: { desde: '2026-01-01' } }, wrapper: Wrapper },
    )

    await waitFor(() => expect(result.current.data).toEqual(resumen))

    let resolveSecond: ((value: MetricResumen) => void) | undefined
    mockedResumen.mockImplementationOnce(
      () =>
        new Promise<MetricResumen>((resolve) => {
          resolveSecond = resolve
        }),
    )

    rerender({ params: { desde: '2026-02-01' } })

    await waitFor(() =>
      expect(mockedResumen).toHaveBeenLastCalledWith({ desde: '2026-02-01' }),
    )
    expect(result.current.data).toEqual(resumen)
    expect(result.current.isPlaceholderData).toBe(true)

    resolveSecond?.(otherResumen)
    await waitFor(() => expect(result.current.data).toEqual(otherResumen))
  })
})
