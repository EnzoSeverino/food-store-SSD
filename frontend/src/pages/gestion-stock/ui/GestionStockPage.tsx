import { Package } from 'lucide-react'

import {
  Alert,
  EmptyState,
  PageContainer,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

import {
  GESTION_STOCK_PAGE_SIZE,
  useGestionStockController,
} from '../model/use-gestion-stock-controller'
import { StockFiltersCard } from './StockFiltersCard'
import { StockTableRow } from './StockTableRow'

export function GestionStockPage() {
  const controller = useGestionStockController()

  return (
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Inventario y control de stock
        </h1>
        <p className="text-sm text-ink-muted">
          Ajustá el stock y la disponibilidad de los productos del catálogo.
        </p>
      </div>

      <StockFiltersCard
        search={controller.search}
        disponibilidad={controller.disponibilidad}
        includeDeleted={controller.includeDeleted}
        onSearchChange={controller.setSearch}
        onDisponibilidadChange={controller.setDisponibilidad}
        onIncludeDeletedChange={controller.toggleIncludeDeleted}
      />

      <div className="mt-5">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando stock...
            </p>
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <Alert variant="error">No se pudieron cargar los productos.</Alert>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <EmptyState
            icon={<Package className="size-10" />}
            title="No hay productos."
            description="Ajustá los filtros de búsqueda o disponibilidad."
          />
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <Table>
            <TableHead>
              <TableRow className="hover:bg-transparent">
                <TableHeaderCell>Producto</TableHeaderCell>
                <TableHeaderCell>Stock actual</TableHeaderCell>
                <TableHeaderCell>Ajuste rápido</TableHeaderCell>
                <TableHeaderCell>Disponibilidad</TableHeaderCell>
                <TableHeaderCell>Ajuste exacto</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {controller.items.map((product) => (
                <StockTableRow
                  key={product.id}
                  product={product}
                  isBusy={controller.busyRow === product.id}
                  mode={controller.modeFor(product.id)}
                  amount={controller.amountFor(product.id)}
                  error={controller.rowError[product.id]}
                  onQuickStep={(delta) => void controller.handleQuickStep(product, delta)}
                  onToggleAvailability={() => void controller.handleToggleAvailability(product)}
                  onModeChange={(mode) => controller.setMode(product.id, mode)}
                  onAmountChange={(amount) => controller.setAmount(product.id, amount)}
                  onAdjust={() => void controller.handleAdjust(product)}
                />
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>

      <div className="mt-4">
        <Pagination
          total={controller.total}
          skip={controller.skip}
          limit={GESTION_STOCK_PAGE_SIZE}
          onPageChange={controller.goToSkip}
          itemLabel="productos"
        />
      </div>
    </PageContainer>
  )
}
