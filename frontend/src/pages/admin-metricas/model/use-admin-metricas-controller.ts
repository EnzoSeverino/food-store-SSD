import { useState } from 'react'

import {
  defaultDateRange,
  isValidMetricRange,
  useMetricasProductosTop,
  useMetricasResumen,
  useMetricasVentas,
} from '@/features/metrics-dashboard'
import type { MetricGranularidad } from '@/shared/api'

export const TOP_PRODUCTS = 10
export const INVALID_RANGE_MESSAGE =
  'La fecha desde no puede ser posterior a la fecha hasta.'

export function useAdminMetricasController() {
  const [initialRange] = useState(() => defaultDateRange())
  const [desde, setDesde] = useState(initialRange.desde)
  const [hasta, setHasta] = useState(initialRange.hasta)
  const [granularidad, setGranularidad] = useState<MetricGranularidad>('dia')

  const rangeIsValid = isValidMetricRange(desde, hasta)
  const rangeParams = { desde, hasta }
  const queriesEnabled = rangeIsValid

  const resumenQuery = useMetricasResumen(rangeParams, { enabled: queriesEnabled })
  const ventasQuery = useMetricasVentas(
    { ...rangeParams, granularidad },
    { enabled: queriesEnabled },
  )
  const productosTopQuery = useMetricasProductosTop(
    { ...rangeParams, top: TOP_PRODUCTS },
    { enabled: queriesEnabled },
  )

  const error =
    resumenQuery.error ??
    ventasQuery.error ??
    productosTopQuery.error
  const isLoading =
    resumenQuery.isLoading ||
    ventasQuery.isLoading ||
    productosTopQuery.isLoading

  return {
    desde,
    setDesde,
    hasta,
    setHasta,
    granularidad,
    setGranularidad,
    rangeIsValid,
    resumen: resumenQuery.data ?? null,
    ventasPuntos: ventasQuery.data?.puntos ?? [],
    productosTop: productosTopQuery.data?.items ?? [],
    error,
    isLoading,
  }
}
