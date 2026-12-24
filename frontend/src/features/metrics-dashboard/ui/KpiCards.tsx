import { formatMetricCount, formatMetricMoney } from '../model/format'

export interface KpiCardsProps {
  totalVentas: number
  cantidadPedidos: number
  usuariosRegistrados: number
}

export function KpiCards({
  totalVentas,
  cantidadPedidos,
  usuariosRegistrados,
}: KpiCardsProps) {
  return (
    <section aria-label="Indicadores del período">
      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-sm font-medium text-slate-600">Ventas del período</dt>
          <dd className="mt-1 text-2xl font-semibold text-slate-900">
            {formatMetricMoney(totalVentas)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-sm font-medium text-slate-600">Pedidos</dt>
          <dd className="mt-1 text-2xl font-semibold text-slate-900">
            {formatMetricCount(cantidadPedidos)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-sm font-medium text-slate-600">Usuarios registrados</dt>
          <dd className="mt-1 text-2xl font-semibold text-slate-900">
            {formatMetricCount(usuariosRegistrados)}
          </dd>
        </div>
      </dl>
    </section>
  )
}
