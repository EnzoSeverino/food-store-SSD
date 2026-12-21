import { useId, useState } from 'react'
import { Link } from 'react-router-dom'

import { PedidoEstadoBadge, formatOrderDate, usePedidos } from '@/features/order-visibility'
import { errorMessageFor, toApiError, type EstadoPedidoCodigo, type PedidoListParams } from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { Button, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 10

export function PedidosPage() {
  const estadoId = useId()
  const [estado, setEstado] = useState<EstadoPedidoCodigo | ''>('')
  const [skip, setSkip] = useState(0)

  const params: PedidoListParams = { skip, limit: PAGE_SIZE }
  if (estado) {
    params.estado = estado
  }

  const { data, isLoading, isError, error } = usePedidos(params)
  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total

  function handleEstadoChange(value: string) {
    setEstado(value as EstadoPedidoCodigo | '')
    setSkip(0)
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Mis pedidos</h1>
        <p className="mt-2 text-sm text-slate-600">
          Revisá tus pedidos y seguí el estado de cada uno.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="w-56">
          <label htmlFor={estadoId} className="block text-sm font-medium text-slate-800">
            Estado
          </label>
          <select
            id={estadoId}
            value={estado}
            onChange={(event) => handleEstadoChange(event.target.value)}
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
      </div>

      <div className="mt-6">
        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando pedidos...
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <p role="alert" className="text-sm text-red-700">
            {errorMessageFor(toApiError(error)).message}
          </p>
        ) : null}

        {!isLoading && !isError && data ? (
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
                        Estado
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Productos
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((pedido) => (
                      <tr key={pedido.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          <Link
                            to={`/pedidos/${pedido.id}`}
                            className="text-brand-700 hover:text-brand-800 hover:underline"
                          >
                            Pedido #{pedido.id}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <time dateTime={pedido.created_at}>
                            {formatOrderDate(pedido.created_at)}
                          </time>
                        </td>
                        <td className="px-4 py-3">
                          <PedidoEstadoBadge estado={pedido.estado_codigo} />
                        </td>
                        <td className="px-4 py-3 text-slate-700">{pedido.cantidad_items}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {formatPrice(pedido.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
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
    </section>
  )
}
