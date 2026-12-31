import { Package, Plus } from 'lucide-react'

import { CategorySelect } from '@/features/categories'
import {
  Alert,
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
} from '@/shared/ui'

import {
  GESTION_PRODUCTOS_PAGE_SIZE,
  useGestionProductosController,
  type AvailabilityFilter,
} from '../model/use-gestion-productos-controller'
import { ProductForm } from './ProductForm'
import { ProductsTable } from './ProductsTable'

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
          <ProductsTable
            items={controller.items}
            onEdit={controller.openEdit}
            onDelete={controller.requestDelete}
          />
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
