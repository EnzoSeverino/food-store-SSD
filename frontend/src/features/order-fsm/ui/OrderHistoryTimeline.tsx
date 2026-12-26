import type { HistorialEstadoPedido } from '@/shared/api'
import { formatDateTime } from '@/shared/lib'
import { Alert, Skeleton } from '@/shared/ui'

import { ESTADO_LABELS } from '../model/fsm'

export { formatDateTime as formatHistoryTimestamp }

export interface OrderHistoryTimelineProps {
  history?: readonly HistorialEstadoPedido[] | null
  loading?: boolean
  error?: string | null
}

export function OrderHistoryTimeline({
  history,
  loading = false,
  error = null,
}: OrderHistoryTimelineProps) {
  if (loading) {
    return (
      <div aria-busy="true" className="space-y-2">
        <p role="status" className="text-sm text-ink-muted">
          Cargando historial...
        </p>
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    )
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>
  }

  const entries = history ?? []

  if (entries.length === 0) {
    return <p className="text-sm text-ink-muted">No hay cambios de estado registrados.</p>
  }

  return (
    <ol aria-label="Historial de estados" className="space-y-3">
      {entries.map((entry) => {
        const from = entry.estado_desde ? ESTADO_LABELS[entry.estado_desde] : 'Inicio'
        const to = ESTADO_LABELS[entry.estado_nuevo]

        return (
          <li
            key={entry.id}
            className="rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-ink">
                {from} → {to}
              </span>
              <time dateTime={entry.created_at} className="text-xs tabular-nums text-ink-subtle">
                {formatDateTime(entry.created_at)}
              </time>
            </div>
            <p className="mt-1 text-xs text-ink-muted">Actor: {entry.actor}</p>
            {entry.motivo ? (
              <p className="mt-1 text-sm text-ink">Motivo: {entry.motivo}</p>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
