import { keepPreviousData, useQuery } from '@tanstack/react-query'

import {
  getMetricasPedidosPorEstado,
  getMetricasProductosTop,
  getMetricasResumen,
  getMetricasVentas,
  type MetricPedidosPorEstadoResponse,
  type MetricProductosTopParams,
  type MetricProductosTopResponse,
  type MetricRangeParams,
  type MetricResumen,
  type MetricVentasParams,
  type MetricVentasResponse,
} from '@/shared/api'

export const METRICAS_QUERY_KEY = ['admin', 'metricas'] as const

export interface MetricsQueryOptions {
  enabled?: boolean
}

export function metricasResumenQueryKey(params: MetricRangeParams = {}) {
  return [...METRICAS_QUERY_KEY, 'resumen', params] as const
}

export function metricasVentasQueryKey(params: MetricVentasParams = {}) {
  return [...METRICAS_QUERY_KEY, 'ventas', params] as const
}

export function metricasProductosTopQueryKey(params: MetricProductosTopParams = {}) {
  return [...METRICAS_QUERY_KEY, 'productos-top', params] as const
}

export function metricasPedidosPorEstadoQueryKey(params: MetricRangeParams = {}) {
  return [...METRICAS_QUERY_KEY, 'pedidos-por-estado', params] as const
}

export function useMetricasResumen(
  params: MetricRangeParams = {},
  options: MetricsQueryOptions = {},
) {
  return useQuery<MetricResumen>({
    queryKey: metricasResumenQueryKey(params),
    queryFn: () => getMetricasResumen(params),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

export function useMetricasVentas(
  params: MetricVentasParams = {},
  options: MetricsQueryOptions = {},
) {
  return useQuery<MetricVentasResponse>({
    queryKey: metricasVentasQueryKey(params),
    queryFn: () => getMetricasVentas(params),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

export function useMetricasProductosTop(
  params: MetricProductosTopParams = {},
  options: MetricsQueryOptions = {},
) {
  return useQuery<MetricProductosTopResponse>({
    queryKey: metricasProductosTopQueryKey(params),
    queryFn: () => getMetricasProductosTop(params),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

export function useMetricasPedidosPorEstado(
  params: MetricRangeParams = {},
  options: MetricsQueryOptions = {},
) {
  return useQuery<MetricPedidosPorEstadoResponse>({
    queryKey: metricasPedidosPorEstadoQueryKey(params),
    queryFn: () => getMetricasPedidosPorEstado(params),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}
