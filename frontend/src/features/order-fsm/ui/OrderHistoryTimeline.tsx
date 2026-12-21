import type { HistorialEstadoPedido } from '@/shared/api'
import { Skeleton } from '@/shared/ui'

import { ESTADO_LABELS } from '../model/fsm'

export interface OrderHistoryTimelineProps {
  history?: readonly HistorialEstadoPedido[] | null
  loading?: boolean
  error?: string | null
}

export function formatHistoryTimestamp(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
}

export function OrderHistoryTimeline({
  history,
  loading = false,
  error = null,
}: OrderHistoryTimelineProps) {
  if (loading) {
    return (
      <div aria-busy="true" className="space-y-2">
        <p role="status" className="text-sm text-slate-600">
          Cargando historial...
        </p>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {error}
      </p>
    )
  }

  const entries = history ?? []

  if (entries.length === 0) {
    return <p className="text-sm text-slate-600">No hay cambios de estado registrados.</p>
  }

  return (
    <ol aria-label="Historial de estados" className="space-y-3">
      {entries.map((entry) => {
        const from = entry.estado_desde ? ESTADO_LABELS[entry.estado_desde] : 'Inicio'
        const to = ESTADO_LABELS[entry.estado_nuevo]

        return (
          <li
            key={entry.id}
            className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-slate-900">
                {from} → {to}
              </span>
              <time dateTime={entry.created_at} className="text-xs text-slate-500">
                {formatHistoryTimestamp(entry.created_at)}
              </time>
            </div>
            <p className="mt-1 text-xs text-slate-600">Actor: {entry.actor}</p>
            {entry.motivo ? (
              <p className="mt-1 text-sm text-slate-700">Motivo: {entry.motivo}</p>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
