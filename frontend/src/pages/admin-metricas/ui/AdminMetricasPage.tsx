import { Calendar } from 'lucide-react'
import { useId } from 'react'

import {
  GRANULARIDAD_LABELS,
  GRANULARIDAD_OPTIONS,
  KpiCards,
  METRIC_DATE_PRESETS,
  OrderStatusChart,
  SalesEvolutionChart,
  TopProductsChart,
  mapMetricError,
} from '@/features/metrics-dashboard'
import type { MetricGranularidad } from '@/shared/api'
import { cn } from '@/shared/lib/cn'
import { Alert, Card, Input, PageContainer, Select, Skeleton } from '@/shared/ui'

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
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Métricas
        </h1>
        <p className="text-sm text-ink-muted">
          Revisá las ventas, los pedidos y los usuarios registrados del período seleccionado.
        </p>
      </div>

      <Card padding="sm" className="mt-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            <Calendar className="size-3.5" aria-hidden="true" />
            Período
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Presets de período">
            {METRIC_DATE_PRESETS.map((preset) => {
              const isActive = controller.activePreset === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => controller.applyPreset(preset.id)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    isActive
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-border-strong bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink',
                  )}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3 lg:max-w-2xl">
          <Input
            label="Desde"
            name="desde"
            type="date"
            value={controller.desde}
            onChange={(event) => controller.setDesde(event.target.value)}
          />

          <Input
            label="Hasta"
            name="hasta"
            type="date"
            value={controller.hasta}
            onChange={(event) => controller.setHasta(event.target.value)}
          />

          <Select
            id={granularidadId}
            label="Granularidad"
            value={controller.granularidad}
            onChange={(event) =>
              controller.setGranularidad(event.target.value as MetricGranularidad)
            }
          >
            {GRANULARIDAD_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {GRANULARIDAD_LABELS[option]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="mt-6 space-y-6">
        {!controller.rangeIsValid ? (
          <Alert variant="error">{INVALID_RANGE_MESSAGE}</Alert>
        ) : controller.error ? (
          <Alert variant="error">{mapMetricError(controller.error)}</Alert>
        ) : controller.isLoading ? (
          <div aria-busy="true" className="space-y-4">
            <p role="status" className="text-sm text-ink-muted">
              Cargando métricas...
            </p>
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        ) : (
          <>
            {controller.resumen ? (
              <KpiCards
                totalVentas={controller.resumen.total_ventas}
                cantidadPedidos={controller.resumen.cantidad_pedidos}
                usuariosRegistrados={controller.resumen.usuarios_registrados}
                pendientesCantidad={controller.resumen.pendientes_cantidad}
                pendientesMonto={controller.resumen.pendientes_monto}
              />
            ) : null}

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <SalesEvolutionChart puntos={controller.ventasPuntos} />
              </div>
              <div className="xl:col-span-4">
                <OrderStatusChart items={controller.resumen?.pedidos_por_estado ?? []} />
              </div>
              <div className="xl:col-span-12">
                <TopProductsChart items={controller.productosTop} />
              </div>
            </div>
          </>
        )}
      </div>
    </PageContainer>
  )
}
