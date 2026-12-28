import { ClipboardList, RotateCcw, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'

import { OrderHistoryTimeline, OrderStateActions } from '@/features/order-fsm'
import { PedidoDetailView, PedidoEstadoBadge, formatOrderDate } from '@/features/order-visibility'
import { PaymentStatusSection, useSincronizarPago } from '@/features/payments'
import { errorMessageFor, toApiError, type EstadoPedidoCodigo } from '@/shared/api'
import { cn, ESTADO_LABELS, formatPrice } from '@/shared/lib'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  PageContainer,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

import {
  GESTION_PEDIDOS_PAGE_SIZE,
  useGestionPedidosController,
} from '../model/use-gestion-pedidos-controller'

const ESTADO_TABS: ReadonlyArray<{ value: EstadoPedidoCodigo | ''; label: string }> = [
  { value: '', label: 'Todos' },
  ...(Object.entries(ESTADO_LABELS) as Array<[EstadoPedidoCodigo, string]>).map(
    ([value, label]) => ({ value, label }),
  ),
]

export function GestionPedidosPage() {
  const estadoId = useId()
  const detailRef = useRef<HTMLElement | null>(null)
  const controller = useGestionPedidosController()
  const syncPago = useSincronizarPago()
  const { detailQuery } = controller

  useEffect(() => {
    if (controller.selectedPedidoId === null) return
    detailRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [controller.selectedPedidoId])

  return (
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Panel de Pedidos
        </h1>
        <p className="text-sm text-ink-muted">
          Filtrá pedidos por estado, rango de fechas o cliente y operá su estado desde el detalle.
        </p>
      </div>

      <div className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label="Filtrar pedidos por estado"
          className="flex min-w-max items-center gap-6 border-b border-border"
        >
          {ESTADO_TABS.map((tab) => {
            const isActive = controller.estado === tab.value
            return (
              <button
                key={tab.value || 'TODOS'}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => controller.setEstado(tab.value)}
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
              value={controller.estado}
              onChange={(event) =>
                controller.setEstado(event.target.value as EstadoPedidoCodigo | '')
              }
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
              value={controller.desde}
              onChange={(event) => controller.setDesde(event.target.value)}
            />
          </div>

          <div className="lg:col-span-2">
            <Input
              label="Hasta"
              name="hasta"
              type="date"
              value={controller.hasta}
              onChange={(event) => controller.setHasta(event.target.value)}
            />
          </div>

          <div className="lg:col-span-5">
            <Input
              label="Buscar pedido o cliente"
              name="busqueda"
              type="search"
              value={controller.search}
              onChange={(event) => controller.setSearch(event.target.value)}
              placeholder="Ej: 15 o Ada"
              hint="Número de pedido o nombre del cliente."
            />
          </div>
        </div>

        {controller.hasActiveFilters ? (
          <div className="mt-3 flex justify-end border-t border-border pt-3">
            <Button type="button" variant="ghost" size="sm" onClick={controller.clearFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Limpiar filtros
            </Button>
          </div>
        ) : null}
      </Card>

      <div className="mt-6 space-y-4">
        {controller.hasInvalidDateRange ? (
          <Alert variant="error">El rango de fechas no es válido.</Alert>
        ) : null}

        {controller.isLoading && !controller.hasInvalidDateRange ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando pedidos...
            </p>
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : null}

        {!controller.hasInvalidDateRange && !controller.isLoading && controller.isError ? (
          <Alert variant="error">{errorMessageFor(toApiError(controller.error)).message}</Alert>
        ) : null}

        {!controller.hasInvalidDateRange && !controller.isLoading && !controller.isError ? (
          <>
            {controller.items.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-10" />}
                title="No hay pedidos para mostrar."
                description="Ajustá los filtros de estado, fechas o búsqueda para ver otros pedidos."
              />
            ) : (
              <Table>
                <TableHead>
                  <TableRow className="hover:bg-transparent">
                    <TableHeaderCell>Pedido</TableHeaderCell>
                    <TableHeaderCell>Fecha</TableHeaderCell>
                    <TableHeaderCell>Cliente</TableHeaderCell>
                    <TableHeaderCell>Estado</TableHeaderCell>
                    <TableHeaderCell>Productos</TableHeaderCell>
                    <TableHeaderCell>Total</TableHeaderCell>
                    <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {controller.items.map((pedido) => {
                    const isSelected = controller.selectedPedidoId === pedido.id
                    return (
                      <TableRow
                        key={pedido.id}
                        data-selected={isSelected ? 'true' : undefined}
                        className={cn(isSelected && 'bg-brand-50/50 hover:bg-brand-50/70')}
                      >
                        <TableCell className="font-medium tabular-nums">#{pedido.id}</TableCell>
                        <TableCell className="tabular-nums text-ink-muted">
                          <time dateTime={pedido.created_at}>
                            {formatOrderDate(pedido.created_at)}
                          </time>
                        </TableCell>
                        <TableCell className="text-ink-muted">{pedido.cliente_nombre}</TableCell>
                        <TableCell>
                          <PedidoEstadoBadge estado={pedido.estado_codigo} />
                        </TableCell>
                        <TableCell className="tabular-nums text-ink-muted">
                          {pedido.cantidad_items}
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums">
                          {formatPrice(pedido.total)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant={isSelected ? 'primary' : 'secondary'}
                            size="sm"
                            aria-label={`Ver detalle del pedido #${pedido.id}`}
                            onClick={() => controller.setSelectedPedidoId(pedido.id)}
                          >
                            Ver detalle
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}

            <Pagination
              total={controller.total}
              skip={controller.skip}
              limit={GESTION_PEDIDOS_PAGE_SIZE}
              onPageChange={controller.goToSkip}
              itemLabel="pedidos"
            />
          </>
        ) : null}
      </div>

      {controller.selectedPedidoId !== null ? (
        <section ref={detailRef} aria-label="Detalle del pedido seleccionado" className="mt-8">
          <Card padding="md" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Detalle del pedido seleccionado
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={controller.closeDetail}>
                <X className="size-4" aria-hidden="true" />
                Cerrar detalle
              </Button>
            </div>

            {detailQuery.isLoading ? (
              <div aria-busy="true" className="space-y-3">
                <p role="status" className="text-sm text-ink-muted">
                  Cargando pedido...
                </p>
                <Skeleton className="h-12 w-48 rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
            ) : null}

            {!detailQuery.isLoading && detailQuery.isError ? (
              <Alert variant="error">
                {errorMessageFor(toApiError(detailQuery.error)).message}
              </Alert>
            ) : null}

            {!detailQuery.isLoading && !detailQuery.isError && detailQuery.data ? (
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <PedidoDetailView detail={detailQuery.data} showClient />
                </div>

                <div className="space-y-6 lg:col-span-5">
                  <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                    <h3 className="mb-3 font-display text-sm font-semibold text-ink">
                      Acciones de estado
                    </h3>
                    <OrderStateActions
                      pedidoId={controller.selectedPedidoId}
                      estadoActual={detailQuery.data.estado_codigo}
                      formaPagoCodigo={detailQuery.data.forma_pago_codigo}
                      roles={controller.roles}
                    />
                  </div>

                  <PaymentStatusSection
                    pedido={detailQuery.data}
                    pago={detailQuery.data.pago}
                    showAction={false}
                    onSync={() => syncPago.mutate(detailQuery.data.id)}
                    isSyncing={syncPago.isPending}
                  />

                  <div>
                    <h3 className="mb-3 font-display text-sm font-semibold text-ink">
                      Historial de estados
                    </h3>
                    <OrderHistoryTimeline history={detailQuery.data.historial} />
                  </div>
                </div>
              </div>
            ) : null}
          </Card>
        </section>
      ) : null}
    </PageContainer>
  )
}
