import { useId } from 'react'
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'

import type { MetricEstadoItem } from '@/shared/api'
import { ESTADO_LABELS } from '@/shared/lib'

import { formatMetricCount } from '../model/format'

const PIE_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#8b5cf6', '#0ea5e9', '#dc2626']

export interface OrderStatusChartProps {
  items: MetricEstadoItem[]
}

export function OrderStatusChart({ items }: OrderStatusChartProps) {
  const headingId = useId()
  const totalPedidos = items.reduce((sum, item) => sum + item.cantidad, 0)
  const hasData = items.length > 0 && totalPedidos > 0
  const pieData = items.map((item) => ({
    name: ESTADO_LABELS[item.estado_codigo],
    value: item.cantidad,
  }))

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      <h2 id={headingId} className="text-lg font-semibold text-slate-900">
        Pedidos por estado
      </h2>

      {!hasData ? (
        <p className="mt-4 text-sm text-slate-600">
          No hay pedidos para el período seleccionado.
        </p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" outerRadius="80%">
                  {pieData.map((entry, index) => (
                    <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <ul
            aria-label="Pedidos por estado"
            className="mt-4 space-y-1 text-sm text-slate-700"
          >
            {items.map((item) => (
              <li key={item.estado_codigo} className="flex justify-between gap-3">
                <span>{ESTADO_LABELS[item.estado_codigo]}</span>
                <span className="font-medium text-slate-900">
                  {formatMetricCount(item.cantidad)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
