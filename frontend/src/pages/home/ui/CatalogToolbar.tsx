import { Clock, MapPin, Search } from 'lucide-react'

export interface CatalogToolbarProps {
  busqueda: string
  onBusquedaChange: (value: string) => void
  zonaEntrega: string | null
  horarioAtencion: string | null
}

export function CatalogToolbar({
  busqueda,
  onBusquedaChange,
  zonaEntrega,
  horarioAtencion,
}: CatalogToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="relative flex w-full min-w-0 flex-1 items-center sm:min-w-[260px] sm:max-w-xl">
        <label htmlFor="catalog-search" className="sr-only">
          Buscar
        </label>
        <Search
          className="pointer-events-none absolute left-4 size-4 text-ink-subtle"
          aria-hidden="true"
        />
        <input
          id="catalog-search"
          name="busqueda"
          type="search"
          value={busqueda}
          onChange={(event) => onBusquedaChange(event.target.value)}
          placeholder="Buscar platos, pizzas, hamburguesas..."
          className="h-11 w-full rounded-full border border-border bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        />
      </div>

      {zonaEntrega || horarioAtencion ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {zonaEntrega ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm text-ink">
              <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
              <span>{zonaEntrega}</span>
            </span>
          ) : null}
          {horarioAtencion ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm text-ink">
              <Clock className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
              <span>{horarioAtencion}</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
