import { useId, useState } from 'react'

import {
  GRANULARIDAD_LABELS,
  GRANULARIDAD_OPTIONS,
  KpiCards,
  OrderStatusChart,
  SalesEvolutionChart,
  TopProductsChart,
  defaultDateRange,
  isValidMetricRange,
  mapMetricError,
  useMetricasPedidosPorEstado,
  useMetricasProductosTop,
  useMetricasResumen,
  useMetricasVentas,
} from '@/features/metrics-dashboard'
import type { MetricGranularidad } from '@/shared/api'
import { Input, Skeleton } from '@/shared/ui'

export const TOP_PRODUCTS = 10
export const INVALID_RANGE_MESSAGE =
  'La fecha desde no puede ser posterior a la fecha hasta.'

export function AdminMetricasPage() {
  const granularidadId = useId()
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
  const pedidosPorEstadoQuery = useMetricasPedidosPorEstado(rangeParams, {
    enabled: queriesEnabled,
  })

  const error =
    resumenQuery.error ??
    ventasQuery.error ??
    productosTopQuery.error ??
    pedidosPorEstadoQuery.error
  const isLoading =
    resumenQuery.isLoading ||
    ventasQuery.isLoading ||
    productosTopQuery.isLoading ||
    pedidosPorEstadoQuery.isLoading

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Métricas</h1>
        <p className="mt-2 text-sm text-slate-600">
          Revisá las ventas, los pedidos y los usuarios registrados del período seleccionado.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Input
            label="Desde"
            name="desde"
            type="date"
            value={desde}
            onChange={(event) => setDesde(event.target.value)}
          />
        </div>

        <div className="w-44">
          <Input
            label="Hasta"
            name="hasta"
            type="date"
            value={hasta}
            onChange={(event) => setHasta(event.target.value)}
          />
        </div>

        <div className="w-56">
          <label
            htmlFor={granularidadId}
            className="block text-sm font-medium text-slate-800"
          >
            Granularidad
          </label>
          <select
            id={granularidadId}
            value={granularidad}
            onChange={(event) => setGranularidad(event.target.value as MetricGranularidad)}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {GRANULARIDAD_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {GRANULARIDAD_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {!rangeIsValid ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {INVALID_RANGE_MESSAGE}
          </p>
        ) : error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {mapMetricError(error)}
          </p>
        ) : isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando métricas...
            </p>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <>
            {resumenQuery.data ? (
              <KpiCards
                totalVentas={resumenQuery.data.total_ventas}
                cantidadPedidos={resumenQuery.data.cantidad_pedidos}
                usuariosRegistrados={resumenQuery.data.usuarios_registrados}
              />
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <SalesEvolutionChart puntos={ventasQuery.data?.puntos ?? []} />
              <OrderStatusChart items={pedidosPorEstadoQuery.data?.items ?? []} />
              <div className="lg:col-span-2">
                <TopProductsChart items={productosTopQuery.data?.items ?? []} />
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
