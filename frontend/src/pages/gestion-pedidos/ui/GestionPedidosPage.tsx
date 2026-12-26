import { useId } from 'react'

import { OrderHistoryTimeline, OrderStateActions } from '@/features/order-fsm'
import {
  PedidoDetailView,
  PedidoEstadoBadge,
  formatOrderDate,
} from '@/features/order-visibility'
import { PaymentStatusSection } from '@/features/payments'
import { errorMessageFor, toApiError, type EstadoPedidoCodigo } from '@/shared/api'
import { ESTADO_LABELS, formatPrice } from '@/shared/lib'
import { Button, Input, Skeleton } from '@/shared/ui'

import { useGestionPedidosController } from '../model/use-gestion-pedidos-controller'

export function GestionPedidosPage() {
  const estadoId = useId()
  const controller = useGestionPedidosController()
  const { detailQuery } = controller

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
            value={controller.estado}
            onChange={(event) => controller.setEstado(event.target.value as EstadoPedidoCodigo | '')}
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
            value={controller.desde}
            onChange={(event) => controller.setDesde(event.target.value)}
          />
        </div>

        <div className="w-40">
          <Input
            label="Hasta"
            name="hasta"
            type="date"
            value={controller.hasta}
            onChange={(event) => controller.setHasta(event.target.value)}
          />
        </div>

        <div className="w-72">
          <Input
            label="Buscar pedido o cliente"
            name="busqueda"
            value={controller.search}
            onChange={(event) => controller.setSearch(event.target.value)}
            placeholder="Ej: 15 o Ada"
            hint="Número de pedido o nombre del cliente."
          />
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {controller.hasInvalidDateRange ? (
          <p role="alert" className="text-sm text-red-700">
            El rango de fechas no es válido.
          </p>
        ) : null}

        {controller.isLoading && !controller.hasInvalidDateRange ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando pedidos...
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}

        {!controller.hasInvalidDateRange && !controller.isLoading && controller.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {errorMessageFor(toApiError(controller.error)).message}
          </p>
        ) : null}

        {!controller.hasInvalidDateRange && !controller.isLoading && !controller.isError ? (
          <>
            {controller.items.length === 0 ? (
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
                    {controller.items.map((pedido) => (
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
                            onClick={() => controller.setSelectedPedidoId(pedido.id)}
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
              <p className="text-sm text-slate-600">Total: {controller.total} pedidos</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!controller.canPrev}
                  onClick={controller.goPrev}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!controller.canNext}
                  onClick={controller.goNext}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {controller.selectedPedidoId !== null ? (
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
                pedidoId={controller.selectedPedidoId}
                estadoActual={detailQuery.data.estado_codigo}
                formaPagoCodigo={detailQuery.data.forma_pago_codigo}
                roles={controller.roles}
              />
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-800">Historial de estados</h3>
                <OrderHistoryTimeline history={detailQuery.data.historial} />
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </section>
  )
}
