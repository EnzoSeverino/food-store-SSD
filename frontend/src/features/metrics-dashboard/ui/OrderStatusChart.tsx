import { useId } from 'react'
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'

import type { EstadoPedidoCodigo, MetricEstadoItem } from '@/shared/api'
import { ESTADO_LABELS } from '@/shared/lib'
import { Card, EmptyState } from '@/shared/ui'

import { formatMetricCount } from '../model/format'

const STATUS_COLORS: Record<EstadoPedidoCodigo, string> = {
  PENDIENTE: '#d97706',
  CONFIRMADO: '#2563eb',
  EN_PREP: '#c23e19',
  EN_CAMINO: '#78716c',
  ENTREGADO: '#059669',
  CANCELADO: '#dc2626',
}

export interface OrderStatusChartProps {
  items: MetricEstadoItem[]
}

export function OrderStatusChart({ items }: OrderStatusChartProps) {
  const headingId = useId()
  const totalPedidos = items.reduce((sum, item) => sum + item.cantidad, 0)
  const hasData = items.length > 0 && totalPedidos > 0
  const pieData = items.map((item) => ({
    codigo: item.estado_codigo,
    name: ESTADO_LABELS[item.estado_codigo],
    value: item.cantidad,
  }))

  return (
    <Card as="section" aria-labelledby={headingId} padding="md">
      <h2 id={headingId} className="font-display text-lg font-semibold text-ink">
        Pedidos por estado
      </h2>

      {!hasData ? (
        <EmptyState
          className="mt-4"
          title="No hay pedidos para el período seleccionado."
        />
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="52%"
                  outerRadius="80%"
                  paddingAngle={2}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.codigo} fill={STATUS_COLORS[entry.codigo] ?? '#78716c'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e7e5e4',
                    borderRadius: '12px',
                    color: '#1c1917',
                  }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <ul
            aria-label="Pedidos por estado"
            className="mt-4 space-y-2 text-sm text-ink-muted"
          >
            {items.map((item) => (
              <li key={item.estado_codigo} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: STATUS_COLORS[item.estado_codigo] ?? '#78716c' }}
                  />
                  <span>{ESTADO_LABELS[item.estado_codigo]}</span>
                </span>
                <span className="font-semibold tabular-nums text-ink">
                  {formatMetricCount(item.cantidad)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
