import { useId } from 'react'

import {
  GRANULARIDAD_LABELS,
  GRANULARIDAD_OPTIONS,
  KpiCards,
  OrderStatusChart,
  SalesEvolutionChart,
  TopProductsChart,
  mapMetricError,
} from '@/features/metrics-dashboard'
import type { MetricGranularidad } from '@/shared/api'
import { Input, Skeleton } from '@/shared/ui'

import {
  INVALID_RANGE_MESSAGE,
  TOP_PRODUCTS,
  useAdminMetricasController,
} from '../model/use-admin-metricas-controller'

export { INVALID_RANGE_MESSAGE, TOP_PRODUCTS }

export function AdminMetricasPage() {
  const granularidadId = useId()
  const controller = useAdminMetricasController()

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
            value={controller.desde}
            onChange={(event) => controller.setDesde(event.target.value)}
          />
        </div>

        <div className="w-44">
          <Input
            label="Hasta"
            name="hasta"
            type="date"
            value={controller.hasta}
            onChange={(event) => controller.setHasta(event.target.value)}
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
            value={controller.granularidad}
            onChange={(event) =>
              controller.setGranularidad(event.target.value as MetricGranularidad)
            }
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
        {!controller.rangeIsValid ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {INVALID_RANGE_MESSAGE}
          </p>
        ) : controller.error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {mapMetricError(controller.error)}
          </p>
        ) : controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando métricas...
            </p>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <>
            {controller.resumen ? (
              <KpiCards
                totalVentas={controller.resumen.total_ventas}
                cantidadPedidos={controller.resumen.cantidad_pedidos}
                usuariosRegistrados={controller.resumen.usuarios_registrados}
              />
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <SalesEvolutionChart puntos={controller.ventasPuntos} />
              <OrderStatusChart items={controller.resumen?.pedidos_por_estado ?? []} />
              <div className="lg:col-span-2">
                <TopProductsChart items={controller.productosTop} />
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
