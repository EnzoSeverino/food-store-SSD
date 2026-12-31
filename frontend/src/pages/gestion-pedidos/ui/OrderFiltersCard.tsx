import { RotateCcw } from 'lucide-react'
import { useId } from 'react'

import type { EstadoPedidoCodigo } from '@/shared/api'
import { cn, ESTADO_LABELS } from '@/shared/lib'
import { Button, Card, Input, Select } from '@/shared/ui'

const ESTADO_TABS: ReadonlyArray<{ value: EstadoPedidoCodigo | ''; label: string }> = [
  { value: '', label: 'Todos' },
  ...(Object.entries(ESTADO_LABELS) as Array<[EstadoPedidoCodigo, string]>).map(
    ([value, label]) => ({ value, label }),
  ),
]

export interface OrderFiltersCardProps {
  estado: EstadoPedidoCodigo | ''
  desde: string
  hasta: string
  search: string
  hasActiveFilters: boolean
  onEstadoChange: (value: EstadoPedidoCodigo | '') => void
  onDesdeChange: (value: string) => void
  onHastaChange: (value: string) => void
  onSearchChange: (value: string) => void
  onClearFilters: () => void
}

export function OrderFiltersCard({
  estado,
  desde,
  hasta,
  search,
  hasActiveFilters,
  onEstadoChange,
  onDesdeChange,
  onHastaChange,
  onSearchChange,
  onClearFilters,
}: OrderFiltersCardProps) {
  const estadoId = useId()

  return (
    <>
      <div className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label="Filtrar pedidos por estado"
          className="flex min-w-max items-center gap-6 border-b border-border"
        >
          {ESTADO_TABS.map((tab) => {
            const isActive = estado === tab.value
            return (
              <button
                key={tab.value || 'TODOS'}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onEstadoChange(tab.value)}
                className={cn(
                  'shrink-0 whitespace-nowrap border-b-2 pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  isActive
                    ? 'border-brand-600 text-brand-600'
                    : 'border-transparent text-ink-muted hover:text-ink',
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      <Card padding="sm" className="mt-5">
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <Select
              id={estadoId}
              label="Estado"
              value={estado}
              onChange={(event) => onEstadoChange(event.target.value as EstadoPedidoCodigo | '')}
            >
              <option value="">Todos</option>
              {Object.entries(ESTADO_LABELS).map(([codigo, label]) => (
                <option key={codigo} value={codigo}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          <div className="lg:col-span-2">
            <Input
              label="Desde"
              name="desde"
              type="date"
              value={desde}
              onChange={(event) => onDesdeChange(event.target.value)}
            />
          </div>

          <div className="lg:col-span-2">
            <Input
              label="Hasta"
              name="hasta"
              type="date"
              value={hasta}
              onChange={(event) => onHastaChange(event.target.value)}
            />
          </div>

          <div className="lg:col-span-5">
            <Input
              label="Buscar pedido o cliente"
              name="busqueda"
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Ej: 15 o Ada"
              hint="Número de pedido o nombre del cliente."
            />
          </div>
        </div>

        {hasActiveFilters ? (
          <div className="mt-3 flex justify-end border-t border-border pt-3">
            <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Limpiar filtros
            </Button>
          </div>
        ) : null}
      </Card>
    </>
  )
}
