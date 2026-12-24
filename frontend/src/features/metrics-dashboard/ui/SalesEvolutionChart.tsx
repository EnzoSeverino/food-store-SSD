import { useId } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { MetricVentaPunto } from '@/shared/api'

import { formatMetricCount, formatMetricDate, formatMetricMoney } from '../model/format'

export interface SalesEvolutionChartProps {
  puntos: MetricVentaPunto[]
}

export function SalesEvolutionChart({ puntos }: SalesEvolutionChartProps) {
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      <h2 id={headingId} className="text-lg font-semibold text-slate-900">
        Evolución de ventas
      </h2>

      {puntos.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No hay ventas para el período seleccionado.
        </p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={puntos} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="periodo" tickFormatter={formatMetricDate} />
                <YAxis yAxisId="monto" width={90} />
                <YAxis yAxisId="cantidad" orientation="right" allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line
                  yAxisId="monto"
                  type="monotone"
                  dataKey="monto_total"
                  name="Monto total"
                  stroke="#2563eb"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="cantidad"
                  type="monotone"
                  dataKey="cantidad_pedidos"
                  name="Cantidad de pedidos"
                  stroke="#f59e0b"
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <caption className="sr-only">Ventas por período</caption>
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Período
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Monto total
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Pedidos
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {puntos.map((punto) => (
                  <tr key={punto.periodo}>
                    <th scope="row" className="px-3 py-2 font-medium text-slate-900">
                      <time dateTime={punto.periodo}>{formatMetricDate(punto.periodo)}</time>
                    </th>
                    <td className="px-3 py-2 text-slate-700">
                      {formatMetricMoney(punto.monto_total)}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {formatMetricCount(punto.cantidad_pedidos)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
