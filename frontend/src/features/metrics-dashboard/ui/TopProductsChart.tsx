import { useId } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { MetricProductoTop } from '@/shared/api'

import { formatMetricCount, formatMetricMoney } from '../model/format'

export interface TopProductsChartProps {
  items: MetricProductoTop[]
}

export function TopProductsChart({ items }: TopProductsChartProps) {
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      <h2 id={headingId} className="text-lg font-semibold text-slate-900">
        Productos más vendidos
      </h2>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No hay productos vendidos en el período seleccionado.
        </p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={items} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="nombre" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="cantidad_vendida"
                  name="Cantidad vendida"
                  fill="#16a34a"
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <caption className="sr-only">Ranking de productos</caption>
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Producto
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Cantidad vendida
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Ingreso total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item) => (
                  <tr key={item.producto_id}>
                    <th scope="row" className="px-3 py-2 font-medium text-slate-900">
                      {item.nombre}
                    </th>
                    <td className="px-3 py-2 text-slate-700">
                      {formatMetricCount(item.cantidad_vendida)}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {formatMetricMoney(item.ingreso_total)}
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
