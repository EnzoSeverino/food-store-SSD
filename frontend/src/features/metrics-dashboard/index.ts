export {
  METRICAS_QUERY_KEY,
  metricasPedidosPorEstadoQueryKey,
  metricasProductosTopQueryKey,
  metricasResumenQueryKey,
  metricasVentasQueryKey,
  useMetricasPedidosPorEstado,
  useMetricasProductosTop,
  useMetricasResumen,
  useMetricasVentas,
} from './model/use-metrics'
export type { MetricsQueryOptions } from './model/use-metrics'
export {
  GRANULARIDAD_LABELS,
  GRANULARIDAD_OPTIONS,
  METRIC_DATE_PRESETS,
  defaultDateRange,
  formatMetricCount,
  formatMetricDate,
  formatMetricMoney,
  isValidMetricRange,
  metricDatePresetRange,
} from './model/format'
export type { MetricDatePreset } from './model/format'
export { UNEXPECTED_METRIC_ERROR, mapMetricError } from './model/errors'
export { KpiCards } from './ui/KpiCards'
export type { KpiCardsProps } from './ui/KpiCards'
export { SalesEvolutionChart } from './ui/SalesEvolutionChart'
export type { SalesEvolutionChartProps } from './ui/SalesEvolutionChart'
export { TopProductsChart } from './ui/TopProductsChart'
export type { TopProductsChartProps } from './ui/TopProductsChart'
export { OrderStatusChart } from './ui/OrderStatusChart'
export type { OrderStatusChartProps } from './ui/OrderStatusChart'
