import { ClipboardList } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { errorMessageFor, toApiError } from '@/shared/api'
import { Alert, EmptyState, PageContainer, Pagination, Skeleton } from '@/shared/ui'

import {
  GESTION_PEDIDOS_PAGE_SIZE,
  useGestionPedidosController,
} from '../model/use-gestion-pedidos-controller'
import { OrderFiltersCard } from './OrderFiltersCard'
import { OrdersTable } from './OrdersTable'
import { SelectedOrderPanel } from './SelectedOrderPanel'

export function GestionPedidosPage() {
  const detailRef = useRef<HTMLElement | null>(null)
  const controller = useGestionPedidosController()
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

      <OrderFiltersCard
        estado={controller.estado}
        desde={controller.desde}
        hasta={controller.hasta}
        search={controller.search}
        hasActiveFilters={controller.hasActiveFilters}
        onEstadoChange={controller.setEstado}
        onDesdeChange={controller.setDesde}
        onHastaChange={controller.setHasta}
        onSearchChange={controller.setSearch}
        onClearFilters={controller.clearFilters}
      />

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
              <OrdersTable
                items={controller.items}
                selectedPedidoId={controller.selectedPedidoId}
                onSelectPedido={controller.setSelectedPedidoId}
              />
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
        <SelectedOrderPanel
          sectionRef={detailRef}
          pedidoId={controller.selectedPedidoId}
          roles={controller.roles}
          isLoading={detailQuery.isLoading}
          isError={detailQuery.isError}
          error={detailQuery.error}
          detail={detailQuery.data}
          isSyncingPago={controller.isSyncingPago}
          onSyncPago={controller.syncPago}
          onClose={controller.closeDetail}
        />
      ) : null}
    </PageContainer>
  )
}
