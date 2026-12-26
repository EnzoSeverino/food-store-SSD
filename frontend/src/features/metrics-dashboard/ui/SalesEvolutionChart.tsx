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
import {
  Card,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

import { formatMetricCount, formatMetricDate, formatMetricMoney } from '../model/format'

export interface SalesEvolutionChartProps {
  puntos: MetricVentaPunto[]
}

export function SalesEvolutionChart({ puntos }: SalesEvolutionChartProps) {
  const headingId = useId()

  return (
    <Card as="section" aria-labelledby={headingId} padding="md">
      <h2 id={headingId} className="font-display text-lg font-semibold text-ink">
        Evolución de ventas
      </h2>

      {puntos.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="No hay ventas para el período seleccionado."
        />
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={puntos} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis
                  dataKey="periodo"
                  tickFormatter={formatMetricDate}
                  tick={{ fill: '#57534e', fontSize: 12 }}
                  stroke="#d6d3d1"
                />
                <YAxis
                  yAxisId="monto"
                  width={90}
                  tick={{ fill: '#57534e', fontSize: 12 }}
                  stroke="#d6d3d1"
                />
                <YAxis
                  yAxisId="cantidad"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fill: '#57534e', fontSize: 12 }}
                  stroke="#d6d3d1"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e7e5e4',
                    borderRadius: '12px',
                    color: '#1c1917',
                  }}
                />
                <Legend />
                <Line
                  yAxisId="monto"
                  type="monotone"
                  dataKey="monto_total"
                  name="Monto total"
                  stroke="#c23e19"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="cantidad"
                  type="monotone"
                  dataKey="cantidad_pedidos"
                  name="Cantidad de pedidos"
                  stroke="#d97706"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4">
            <Table>
              <caption className="sr-only">Ventas por período</caption>
              <TableHead>
                <TableRow className="hover:bg-transparent">
                  <TableHeaderCell>Período</TableHeaderCell>
                  <TableHeaderCell>Monto total</TableHeaderCell>
                  <TableHeaderCell>Pedidos</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {puntos.map((punto) => (
                  <TableRow key={punto.periodo}>
                    <th scope="row" className="px-4 py-3 font-medium text-ink">
                      <time dateTime={punto.periodo}>{formatMetricDate(punto.periodo)}</time>
                    </th>
                    <TableCell className="tabular-nums text-ink-muted">
                      {formatMetricMoney(punto.monto_total)}
                    </TableCell>
                    <TableCell className="tabular-nums text-ink-muted">
                      {formatMetricCount(punto.cantidad_pedidos)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </Card>
  )
}
