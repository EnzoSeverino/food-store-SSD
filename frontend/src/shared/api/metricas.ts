import type { EstadoPedidoCodigo } from './pedidos'
import { api, type RequestOptions } from './client'

export type MetricGranularidad = 'dia' | 'semana' | 'mes'

export interface MetricRangeParams {
  desde?: string
  hasta?: string
}

export interface MetricVentasParams extends MetricRangeParams {
  granularidad?: MetricGranularidad
}

export interface MetricProductosTopParams extends MetricRangeParams {
  top?: number
}

export interface MetricProductoTop {
  producto_id: number
  nombre: string
  cantidad_vendida: number
  ingreso_total: number
}

export interface MetricEstadoItem {
  estado_codigo: EstadoPedidoCodigo
  cantidad: number
}

export interface MetricResumen {
  desde: string | null
  hasta: string | null
  total_ventas: number
  cantidad_pedidos: number
  pendientes_cantidad?: number
  pendientes_monto?: number
  usuarios_registrados: number
  pedidos_por_estado: MetricEstadoItem[]
  productos_top: MetricProductoTop[]
}

export interface MetricVentaPunto {
  periodo: string
  monto_total: number
  cantidad_pedidos: number
}

export interface MetricVentasResponse {
  granularidad: MetricGranularidad
  desde: string | null
  hasta: string | null
  puntos: MetricVentaPunto[]
}

export interface MetricProductosTopResponse {
  top: number
  desde: string | null
  hasta: string | null
  items: MetricProductoTop[]
}

export interface MetricPedidosPorEstadoResponse {
  desde: string | null
  hasta: string | null
  total: number
  items: MetricEstadoItem[]
}

function buildRangeParams(params: MetricRangeParams): Record<string, string> {
  const query: Record<string, string> = {}

  if (params.desde) query.desde = params.desde
  if (params.hasta) query.hasta = params.hasta

  return query
}

function buildVentasParams(params: MetricVentasParams): Record<string, string> {
  const query = buildRangeParams(params)

  if (params.granularidad) query.granularidad = params.granularidad

  return query
}

function buildProductosTopParams(
  params: MetricProductosTopParams,
): Record<string, string | number> {
  const query: Record<string, string | number> = buildRangeParams(params)

  if (params.top !== undefined) query.top = params.top

  return query
}

export async function getMetricasResumen(
  params: MetricRangeParams = {},
  options?: RequestOptions,
): Promise<MetricResumen> {
  const { data } = await api.get<MetricResumen>('/admin/metricas/resumen', {
    params: buildRangeParams(params),
    ...(options?.signal ? { signal: options.signal } : {}),
  })

  return data
}

export async function getMetricasVentas(
  params: MetricVentasParams = {},
  options?: RequestOptions,
): Promise<MetricVentasResponse> {
  const { data } = await api.get<MetricVentasResponse>('/admin/metricas/ventas', {
    params: buildVentasParams(params),
    ...(options?.signal ? { signal: options.signal } : {}),
  })

  return data
}

export async function getMetricasProductosTop(
  params: MetricProductosTopParams = {},
  options?: RequestOptions,
): Promise<MetricProductosTopResponse> {
  const { data } = await api.get<MetricProductosTopResponse>('/admin/metricas/productos-top', {
    params: buildProductosTopParams(params),
    ...(options?.signal ? { signal: options.signal } : {}),
  })

  return data
}

export async function getMetricasPedidosPorEstado(
  params: MetricRangeParams = {},
  options?: RequestOptions,
): Promise<MetricPedidosPorEstadoResponse> {
  const { data } = await api.get<MetricPedidosPorEstadoResponse>(
    '/admin/metricas/pedidos-por-estado',
    {
      params: buildRangeParams(params),
      ...(options?.signal ? { signal: options.signal } : {}),
    },
  )

  return data
}
