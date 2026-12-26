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

import { formatMetricCount, formatMetricMoney } from '../model/format'

export interface TopProductsChartProps {
  items: MetricProductoTop[]
}

export function TopProductsChart({ items }: TopProductsChartProps) {
  const headingId = useId()

  return (
    <Card as="section" aria-labelledby={headingId} padding="md">
      <h2 id={headingId} className="font-display text-lg font-semibold text-ink">
        Productos más vendidos
      </h2>

      {items.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="No hay productos vendidos en el período seleccionado."
        />
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={items} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis
                  dataKey="nombre"
                  tick={{ fill: '#57534e', fontSize: 12 }}
                  stroke="#d6d3d1"
                />
                <YAxis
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
                <Bar
                  dataKey="cantidad_vendida"
                  name="Cantidad vendida"
                  fill="#c23e19"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4">
            <Table>
              <caption className="sr-only">Ranking de productos</caption>
              <TableHead>
                <TableRow className="hover:bg-transparent">
                  <TableHeaderCell>Producto</TableHeaderCell>
                  <TableHeaderCell>Cantidad vendida</TableHeaderCell>
                  <TableHeaderCell>Ingreso total</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.producto_id}>
                    <th scope="row" className="px-4 py-3 font-medium text-ink">
                      {item.nombre}
                    </th>
                    <TableCell className="tabular-nums text-ink-muted">
                      {formatMetricCount(item.cantidad_vendida)}
                    </TableCell>
                    <TableCell className="tabular-nums text-ink-muted">
                      {formatMetricMoney(item.ingreso_total)}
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
