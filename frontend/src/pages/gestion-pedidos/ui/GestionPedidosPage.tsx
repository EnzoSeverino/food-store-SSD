import { useEffect, useId, useState } from 'react'

import { OrderHistoryTimeline, OrderStateActions, useOrderHistory } from '@/features/order-fsm'
import { PaymentStatusSection } from '@/features/payments'
import {
  PedidoDetailView,
  PedidoEstadoBadge,
  formatOrderDate,
  usePedidoDetail,
  usePedidos,
} from '@/features/order-visibility'
import {
  errorMessageFor,
  toApiError,
  type EstadoPedidoCodigo,
  type PedidoListParams,
} from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Button, Input, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

export function GestionPedidosPage() {
  const estadoId = useId()
  const user = useAuthStore((state) => state.user)
  const roles = user?.roles ?? []

  const [estado, setEstado] = useState<EstadoPedidoCodigo | ''>('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [skip, setSkip] = useState(0)
  const [selectedPedidoId, setSelectedPedidoId] = useState<number | null>(null)

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [search])

  useEffect(() => {
    setSkip(0)
  }, [estado, desde, hasta, debouncedSearch])

  const params: PedidoListParams = { skip, limit: PAGE_SIZE }
  if (estado) {
    params.estado = estado
  }
  if (desde) {
    params.desde = desde
  }
  if (hasta) {
    params.hasta = hasta
  }
  if (debouncedSearch) {
    params.busqueda = debouncedSearch
  }

  const hasInvalidDateRange = Boolean(desde && hasta && desde > hasta)
  const { data, isLoading, isError, error } = usePedidos(params, {
    enabled: !hasInvalidDateRange,
  })
  const detailQuery = usePedidoDetail(selectedPedidoId)
  const historyQuery = useOrderHistory(selectedPedidoId)

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Panel de Pedidos</h1>
        <p className="mt-2 text-sm text-slate-600">
          Filtrá pedidos por estado, rango de fechas o cliente y operá su estado desde el detalle.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="w-48">
          <label htmlFor={estadoId} className="block text-sm font-medium text-slate-800">
            Estado
          </label>
          <select
            id={estadoId}
            value={estado}
            onChange={(event) => setEstado(event.target.value as EstadoPedidoCodigo | '')}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <option value="">Todos</option>
            {Object.entries(ESTADO_LABELS).map(([codigo, label]) => (
              <option key={codigo} value={codigo}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="w-40">
          <Input
            label="Desde"
            name="desde"
            type="date"
            value={desde}
            onChange={(event) => setDesde(event.target.value)}
          />
        </div>

        <div className="w-40">
          <Input
            label="Hasta"
            name="hasta"
            type="date"
            value={hasta}
            onChange={(event) => setHasta(event.target.value)}
          />
        </div>

        <div className="w-72">
          <Input
            label="Buscar pedido o cliente"
            name="busqueda"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Ej: 15 o Ada"
            hint="Número de pedido o nombre del cliente."
          />
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {hasInvalidDateRange ? (
          <p role="alert" className="text-sm text-red-700">
            El rango de fechas no es válido.
          </p>
        ) : null}

        {isLoading && !hasInvalidDateRange ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando pedidos...
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}

        {!hasInvalidDateRange && !isLoading && isError ? (
          <p role="alert" className="text-sm text-red-700">
            {errorMessageFor(toApiError(error)).message}
          </p>
        ) : null}

        {!hasInvalidDateRange && !isLoading && !isError && data ? (
          <>
            {items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-700">
                No hay pedidos para mostrar.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Pedido
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Fecha
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Cliente
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Estado
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Productos
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Total
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((pedido) => (
                      <tr key={pedido.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">#{pedido.id}</td>
                        <td className="px-4 py-3 text-slate-700">
                          <time dateTime={pedido.created_at}>
                            {formatOrderDate(pedido.created_at)}
                          </time>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{pedido.cliente_nombre}</td>
                        <td className="px-4 py-3">
                          <PedidoEstadoBadge estado={pedido.estado_codigo} />
                        </td>
                        <td className="px-4 py-3 text-slate-700">{pedido.cantidad_items}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {formatPrice(pedido.total)}
                        </td>
                        <td className="px-4 py-3">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`Ver detalle del pedido #${pedido.id}`}
                            onClick={() => setSelectedPedidoId(pedido.id)}
                          >
                            Ver detalle
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">Total: {total} pedidos</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canPrev}
                  onClick={() => setSkip((current) => Math.max(0, current - PAGE_SIZE))}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canNext}
                  onClick={() => setSkip((current) => current + PAGE_SIZE)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {selectedPedidoId !== null ? (
        <section aria-label="Detalle del pedido seleccionado" className="mt-8 space-y-6">
          {detailQuery.isLoading ? (
            <div aria-busy="true" className="space-y-3">
              <p role="status" className="text-sm text-slate-600">
                Cargando pedido...
              </p>
              <Skeleton className="h-12 w-48" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : null}

          {!detailQuery.isLoading && detailQuery.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {errorMessageFor(toApiError(detailQuery.error)).message}
            </p>
          ) : null}

          {!detailQuery.isLoading && !detailQuery.isError && detailQuery.data ? (
            <>
              <PedidoDetailView detail={detailQuery.data} showClient />
              <PaymentStatusSection
                pedido={detailQuery.data}
                pago={detailQuery.data.pago}
                showAction={false}
              />
              <OrderStateActions
                pedidoId={selectedPedidoId}
                estadoActual={detailQuery.data.estado_codigo}
                formaPagoCodigo={detailQuery.data.forma_pago_codigo}
                roles={roles}
              />
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-800">Historial de estados</h3>
                <OrderHistoryTimeline
                  history={historyQuery.data}
                  loading={historyQuery.isLoading}
                  error={
                    historyQuery.isError
                      ? errorMessageFor(toApiError(historyQuery.error)).message
                      : null
                  }
                />
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </section>
  )
}
