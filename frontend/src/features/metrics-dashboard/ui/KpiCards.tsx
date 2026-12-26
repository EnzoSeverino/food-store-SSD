import { Clock, DollarSign, ShoppingBag, Users } from 'lucide-react'

import { cn } from '@/shared/lib/cn'
import { Card } from '@/shared/ui'

import { formatMetricCount, formatMetricMoney } from '../model/format'

export interface KpiCardsProps {
  totalVentas: number
  cantidadPedidos: number
  usuariosRegistrados: number
  pendientesCantidad?: number
  pendientesMonto?: number
}

export function KpiCards({
  totalVentas,
  cantidadPedidos,
  usuariosRegistrados,
  pendientesCantidad,
  pendientesMonto,
}: KpiCardsProps) {
  const showPending = pendientesCantidad !== undefined

  return (
    <section aria-label="Indicadores del período">
      <dl
        className={cn(
          'grid gap-4',
          showPending ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3',
        )}
      >
        <Card padding="md" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-sm font-medium text-ink-muted">Ventas del período</dt>
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-warm text-brand-700"
            >
              <DollarSign className="size-4" />
            </span>
          </div>
          <dd className="font-display text-2xl font-bold tabular-nums text-ink">
            {formatMetricMoney(totalVentas)}
          </dd>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-sm font-medium text-ink-muted">Pedidos</dt>
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted"
            >
              <ShoppingBag className="size-4" />
            </span>
          </div>
          <dd className="font-display text-2xl font-bold tabular-nums text-ink">
            {formatMetricCount(cantidadPedidos)}
          </dd>
        </Card>

        <Card padding="md" className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-sm font-medium text-ink-muted">Usuarios registrados</dt>
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted"
            >
              <Users className="size-4" />
            </span>
          </div>
          <dd className="font-display text-2xl font-bold tabular-nums text-ink">
            {formatMetricCount(usuariosRegistrados)}
          </dd>
        </Card>

        {showPending ? (
          <Card padding="md" className="flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-sm font-medium text-ink-muted">Pedidos pendientes</dt>
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning-50 text-warning-700"
              >
                <Clock className="size-4" />
              </span>
            </div>
            <dd className="flex flex-col gap-0.5">
              <span className="font-display text-2xl font-bold tabular-nums text-ink">
                {formatMetricCount(pendientesCantidad)}
              </span>
              {pendientesMonto !== undefined ? (
                <span className="text-xs tabular-nums text-ink-muted">
                  {formatMetricMoney(pendientesMonto)}
                </span>
              ) : null}
            </dd>
          </Card>
        ) : null}
      </dl>
    </section>
  )
}
