import { Minus, Package, Plus, UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/shared/lib'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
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
  GESTION_STOCK_PAGE_SIZE,
  useGestionStockController,
  type StockAvailabilityFilter,
  type StockMode,
} from '../model/use-gestion-stock-controller'

function ProductThumbnail({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(src.trim()) && !failed

  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-muted text-ink-subtle">
      {showImage ? (
        <img
          src={src}
          alt={name}
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <UtensilsCrossed className="size-4" aria-hidden="true" />
      )}
    </div>
  )
}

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

      <Card padding="sm" className="mt-6">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <Input
              label="Buscar"
              name="busqueda-stock"
              type="search"
              value={controller.search}
              onChange={(e) => controller.setSearch(e.target.value)}
              placeholder="Buscar producto..."
            />
          </div>
          <div className="md:col-span-4">
            <Select
              id="stock-disponibilidad-filter"
              label="Disponibilidad"
              value={controller.disponibilidad}
              onChange={(e) =>
                controller.setDisponibilidad(e.target.value as StockAvailabilityFilter)
              }
            >
              <option value="all">Todos</option>
              <option value="true">Disponibles</option>
              <option value="false">No disponibles</option>
            </Select>
          </div>
          <div className="pb-2 md:col-span-3">
            <Checkbox
              label="Incluir eliminados"
              checked={controller.includeDeleted}
              onChange={(e) => controller.toggleIncludeDeleted(e.target.checked)}
            />
          </div>
        </div>
      </Card>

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
              {controller.items.map((product) => {
                const isDeleted = Boolean(product.deleted_at)
                const isBusy = controller.busyRow === product.id
                const disabled = isDeleted || isBusy
                const isOutOfStock = product.stock_cantidad <= 0

                return (
                  <TableRow
                    key={product.id}
                    className={cn(isDeleted && 'bg-surface-muted/60 text-ink-muted')}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <ProductThumbnail src={product.imagen_url} name={product.nombre} />
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="truncate font-medium text-ink">{product.nombre}</span>
                          {isDeleted ? (
                            <Badge variant="error" className="w-fit">
                              Eliminado
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            isOutOfStock ? 'text-danger-700' : 'text-ink',
                          )}
                        >
                          {product.stock_cantidad}
                        </span>
                        {isOutOfStock ? <Badge variant="error">Sin stock</Badge> : null}
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="inline-flex items-center overflow-hidden rounded-lg border border-border-strong bg-surface">
                        <button
                          type="button"
                          disabled={disabled || isOutOfStock}
                          onClick={() => void controller.handleQuickStep(product, -1)}
                          aria-label={`Restar 1 al stock de ${product.nombre}`}
                          className="inline-flex h-8 w-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="size-3.5" aria-hidden="true" />
                        </button>
                        <span
                          aria-hidden="true"
                          className="border-x border-border px-2 font-mono text-xs font-medium text-ink-subtle"
                        >
                          ±1
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => void controller.handleQuickStep(product, 1)}
                          aria-label={`Sumar 1 al stock de ${product.nombre}`}
                          className="inline-flex h-8 w-8 items-center justify-center text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Badge variant={product.disponible ? 'success' : 'neutral'}>
                          {product.disponible ? 'Disponible' : 'No disponible'}
                        </Badge>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={disabled}
                          onClick={() => void controller.handleToggleAvailability(product)}
                          aria-label={`Cambiar disponibilidad de ${product.nombre}`}
                        >
                          {product.disponible ? 'Deshabilitar' : 'Habilitar'}
                        </Button>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="w-32">
                          <Select
                            label="Modo"
                            value={controller.modeFor(product.id)}
                            onChange={(e) =>
                              controller.setMode(product.id, e.target.value as StockMode)
                            }
                            disabled={disabled}
                            aria-label={`Modo de ajuste para ${product.nombre}`}
                          >
                            <option value="incremento">Incremento</option>
                            <option value="absoluto">Absoluto</option>
                          </Select>
                        </div>
                        <div className="w-24">
                          <Input
                            label="Cantidad"
                            name={`cantidad-${product.id}`}
                            type="number"
                            step="1"
                            value={controller.amountFor(product.id)}
                            onChange={(e) => controller.setAmount(product.id, e.target.value)}
                            disabled={disabled}
                          />
                        </div>
                        <Button
                          size="sm"
                          disabled={disabled}
                          loading={isBusy}
                          onClick={() => void controller.handleAdjust(product)}
                          aria-label={`Aplicar ajuste de stock para ${product.nombre}`}
                        >
                          Aplicar
                        </Button>
                      </div>
                      {controller.rowError[product.id] ? (
                        <Alert variant="error" className="mt-2">
                          {controller.rowError[product.id]}
                        </Alert>
                      ) : null}
                    </TableCell>
                  </TableRow>
                )
              })}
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
