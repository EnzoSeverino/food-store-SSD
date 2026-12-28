import { Package, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'

import { CategorySelect } from '@/features/categories'
import { cn, formatPrice } from '@/shared/lib'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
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
  GESTION_PRODUCTOS_PAGE_SIZE,
  useGestionProductosController,
  type AvailabilityFilter,
} from '../model/use-gestion-productos-controller'
import { ProductForm } from './ProductForm'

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

export function GestionProductosPage() {
  const controller = useGestionProductosController()

  return (
    <PageContainer size="xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Gestión de productos
          </h1>
          <p className="text-sm text-ink-muted">
            Catálogo administrativo de platos, bebidas y combos.
          </p>
        </div>
        <Button onClick={controller.openCreate}>
          <Plus className="size-4" aria-hidden="true" />
          Nuevo producto
        </Button>
      </div>

      <Card padding="sm" className="mt-6">
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Input
              label="Buscar"
              name="busqueda"
              type="search"
              value={controller.search}
              onChange={(e) => controller.setSearch(e.target.value)}
              placeholder="Buscar producto..."
            />
          </div>
          <div className="lg:col-span-3">
            <CategorySelect
              id="productos-categoria-filter"
              label="Categoría"
              value={controller.categoriaId}
              onChange={controller.setCategoriaId}
              categories={controller.categories}
              includeEmptyOption
              emptyOptionLabel="Todas las categorías"
            />
          </div>
          <div className="lg:col-span-3">
            <Select
              id="productos-disponibilidad-filter"
              label="Estado"
              value={controller.disponibilidad}
              onChange={(e) => controller.setDisponibilidad(e.target.value as AvailabilityFilter)}
            >
              <option value="all">Todos</option>
              <option value="true">Disponibles</option>
              <option value="false">No disponibles</option>
            </Select>
          </div>
          <div className="pb-2 lg:col-span-2">
            <Checkbox
              label="Incluir eliminados"
              checked={controller.includeDeleted}
              onChange={(e) => controller.setIncludeDeleted(e.target.checked)}
            />
          </div>
        </div>
      </Card>

      {controller.actionError && !controller.deleteTarget ? (
        <Alert variant="error" className="mt-4">
          {controller.actionError}
        </Alert>
      ) : null}

      <div className="mt-5">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando productos...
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
            description="Ajustá los filtros o creá un nuevo producto para empezar."
          />
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <Table>
            <TableHead>
              <TableRow className="hover:bg-transparent">
                <TableHeaderCell>Producto</TableHeaderCell>
                <TableHeaderCell>Precio</TableHeaderCell>
                <TableHeaderCell>Stock</TableHeaderCell>
                <TableHeaderCell>Estado</TableHeaderCell>
                <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {controller.items.map((product) => {
                const isDeleted = Boolean(product.deleted_at)
                return (
                  <TableRow
                    key={product.id}
                    className={cn(isDeleted && 'bg-surface-muted/60 text-ink-muted')}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <ProductThumbnail src={product.imagen_url} name={product.nombre} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-ink">{product.nombre}</div>
                          <div className="max-w-[200px] truncate text-xs text-ink-muted sm:max-w-xs lg:max-w-md">
                            {product.descripcion}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium tabular-nums">
                      {formatPrice(product.precio_base)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'tabular-nums',
                        product.stock_cantidad <= 0 && 'font-semibold text-danger-700',
                      )}
                    >
                      {product.stock_cantidad}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={product.disponible ? 'success' : 'neutral'}>
                          {product.disponible ? 'Disponible' : 'No disponible'}
                        </Badge>
                        {isDeleted ? <Badge variant="error">Eliminado</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => controller.openEdit(product)}
                          aria-label={`Editar ${product.nombre}`}
                          disabled={isDeleted}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                          <span className="sr-only">Editar</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger-700 hover:bg-danger-50 hover:text-danger-800"
                          onClick={() => controller.requestDelete(product)}
                          aria-label={`Eliminar ${product.nombre}`}
                          disabled={isDeleted}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          <span className="sr-only">Eliminar</span>
                        </Button>
                      </div>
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
          limit={GESTION_PRODUCTOS_PAGE_SIZE}
          onPageChange={controller.goToSkip}
          itemLabel="productos"
        />
      </div>

      <Modal
        isOpen={controller.mode !== null}
        onClose={controller.closeModal}
        title={controller.mode?.kind === 'edit' ? 'Editar producto' : 'Nuevo producto'}
        size="lg"
      >
        {controller.mode ? (
          <ProductForm
            mode={controller.mode}
            form={controller.form}
            formError={controller.formError}
            fieldError={controller.fieldError}
            editDetailLoading={controller.editDetailLoading}
            editDetailError={controller.editDetailError}
            canSubmit={controller.canSubmitEdit}
            isSaving={controller.isSaving}
            categoryOptions={controller.categoryOptions}
            ingredientOptions={controller.ingredientOptions}
            ingredientsTotal={controller.ingredientsTotal}
            hasMoreIngredients={controller.hasMoreIngredients}
            isLoadingMoreIngredients={controller.isLoadingMoreIngredients}
            onLoadMoreIngredients={controller.loadMoreIngredients}
            onFieldChange={controller.setField}
            onToggleCategory={controller.toggleCategory}
            onSetPrincipalCategory={controller.setPrincipalCategory}
            onToggleIngredient={controller.toggleIngredient}
            onToggleIngredientRemovable={controller.toggleIngredientRemovable}
            onSubmit={controller.handleSubmit}
            onCancel={controller.closeModal}
          />
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        onConfirm={() => void controller.confirmDelete()}
        title="Eliminar producto"
        description={`¿Seguro que querés eliminar el producto "${controller.deleteTarget?.nombre ?? ''}"?`}
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        variant="danger"
        isPending={controller.isDeleting}
        error={controller.deleteTarget ? controller.actionError : null}
      />
    </PageContainer>
  )
}
