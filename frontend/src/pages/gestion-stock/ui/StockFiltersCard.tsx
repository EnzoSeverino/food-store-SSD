import { Card, Checkbox, Input, Select } from '@/shared/ui'

import type { StockAvailabilityFilter } from '../model/use-gestion-stock-controller'

export interface StockFiltersCardProps {
  search: string
  disponibilidad: StockAvailabilityFilter
  includeDeleted: boolean
  onSearchChange: (value: string) => void
  onDisponibilidadChange: (value: StockAvailabilityFilter) => void
  onIncludeDeletedChange: (checked: boolean) => void
}

export function StockFiltersCard({
  search,
  disponibilidad,
  includeDeleted,
  onSearchChange,
  onDisponibilidadChange,
  onIncludeDeletedChange,
}: StockFiltersCardProps) {
  return (
    <Card padding="sm" className="mt-6">
      <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
        <div className="md:col-span-5">
          <Input
            label="Buscar"
            name="busqueda-stock"
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar producto..."
          />
        </div>
        <div className="md:col-span-4">
          <Select
            id="stock-disponibilidad-filter"
            label="Disponibilidad"
            value={disponibilidad}
            onChange={(e) => onDisponibilidadChange(e.target.value as StockAvailabilityFilter)}
          >
            <option value="all">Todos</option>
            <option value="true">Disponibles</option>
            <option value="false">No disponibles</option>
          </Select>
        </div>
        <div className="pb-2 md:col-span-3">
          <Checkbox
            label="Incluir eliminados"
            checked={includeDeleted}
            onChange={(e) => onIncludeDeletedChange(e.target.checked)}
          />
        </div>
      </div>
    </Card>
  )
}
