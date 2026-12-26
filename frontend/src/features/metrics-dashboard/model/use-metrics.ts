import { keepPreviousData, useQuery } from '@tanstack/react-query'

import {
  getMetricasPedidosPorEstado,
  getMetricasProductosTop,
  getMetricasResumen,
  getMetricasVentas,
  queryKeys,
  type MetricPedidosPorEstadoResponse,
  type MetricProductosTopParams,
  type MetricProductosTopResponse,
  type MetricRangeParams,
  type MetricResumen,
  type MetricVentasParams,
  type MetricVentasResponse,
} from '@/shared/api'

export const METRICAS_QUERY_KEY = queryKeys.admin.metricas.all

export interface MetricsQueryOptions {
  enabled?: boolean
}

export function metricasResumenQueryKey(params: MetricRangeParams = {}) {
  return queryKeys.admin.metricas.resumen(params)
}

export function metricasVentasQueryKey(params: MetricVentasParams = {}) {
  return queryKeys.admin.metricas.ventas(params)
}

export function metricasProductosTopQueryKey(params: MetricProductosTopParams = {}) {
  return queryKeys.admin.metricas.productosTop(params)
}

export function metricasPedidosPorEstadoQueryKey(params: MetricRangeParams = {}) {
  return queryKeys.admin.metricas.pedidosPorEstado(params)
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
