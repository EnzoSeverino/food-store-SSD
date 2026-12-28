import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>()
  return {
    ...actual,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  }
})

import { api } from './client'
import {
  getMetricasPedidosPorEstado,
  getMetricasProductosTop,
  getMetricasResumen,
  getMetricasVentas,
} from './metricas'
import * as publicApi from './index'
import type {
  MetricPedidosPorEstadoResponse,
  MetricProductosTopResponse,
  MetricResumen,
  MetricVentasResponse,
} from './metricas'

const mockedApi = vi.mocked(api, true)

const resumen: MetricResumen = {
  desde: '2026-01-01',
  hasta: '2026-01-31',
  total_ventas: 599.5,
  cantidad_pedidos: 2,
  pendientes_cantidad: 1,
  pendientes_monto: 120,
  usuarios_registrados: 2,
  pedidos_por_estado: [{ estado_codigo: 'PENDIENTE', cantidad: 1 }],
  productos_top: [
    {
      producto_id: 7,
      nombre: 'Milanesa',
      cantidad_vendida: 3,
      ingreso_total: 450,
    },
  ],
}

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

beforeEach(() => {
  mockedApi.get.mockReset()
})

describe('metricas api client', () => {
  it('requests the summary with its date range and returns the payload as-is', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: resumen } as never)

    const result = await getMetricasResumen({ desde: '2026-01-01', hasta: '2026-01-31' })

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/metricas/resumen', {
      params: { desde: '2026-01-01', hasta: '2026-01-31' },
    })
    expect(result).toBe(resumen)
  })

  it('omits undefined and empty range params from the summary request', async () => {
    mockedApi.get.mockResolvedValue({ data: resumen } as never)

    await getMetricasResumen({ desde: '2026-01-01', hasta: undefined })
    await getMetricasResumen({ desde: '', hasta: '' })
    await getMetricasResumen()

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/admin/metricas/resumen', {
      params: { desde: '2026-01-01' },
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/admin/metricas/resumen', {
      params: {},
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(3, '/admin/metricas/resumen', {
      params: {},
    })
  })

  it('requests sales evolution with granularity and omits undefined params', async () => {
    mockedApi.get.mockResolvedValue({ data: ventas } as never)

    const result = await getMetricasVentas({
      granularidad: 'semana',
      desde: '2026-01-01',
      hasta: undefined,
    })
    await getMetricasVentas()

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/admin/metricas/ventas', {
      params: { desde: '2026-01-01', granularidad: 'semana' },
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/admin/metricas/ventas', {
      params: {},
    })
    expect(result).toBe(ventas)
  })

  it('requests the top products ranking with the top limit', async () => {
    mockedApi.get.mockResolvedValue({ data: ranking } as never)

    const result = await getMetricasProductosTop({ top: 5, hasta: '2026-01-31' })
    await getMetricasProductosTop()
    await getMetricasProductosTop({ top: 0 })

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/admin/metricas/productos-top', {
      params: { hasta: '2026-01-31', top: 5 },
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/admin/metricas/productos-top', {
      params: {},
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(3, '/admin/metricas/productos-top', {
      params: { top: 0 },
    })
    expect(result).toBe(ranking)
  })

  it('requests orders by state and returns the typed payload unchanged', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: distribucion } as never)

    const result: MetricPedidosPorEstadoResponse = await getMetricasPedidosPorEstado({
      desde: '2026-01-01',
    })

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/metricas/pedidos-por-estado', {
      params: { desde: '2026-01-01' },
    })
    expect(result).toBe(distribucion)
  })

  it('re-exports all metrics functions from the shared api entry point', () => {
    expect(publicApi.getMetricasResumen).toBe(getMetricasResumen)
    expect(publicApi.getMetricasVentas).toBe(getMetricasVentas)
    expect(publicApi.getMetricasProductosTop).toBe(getMetricasProductosTop)
    expect(publicApi.getMetricasPedidosPorEstado).toBe(getMetricasPedidosPorEstado)
  })
})
