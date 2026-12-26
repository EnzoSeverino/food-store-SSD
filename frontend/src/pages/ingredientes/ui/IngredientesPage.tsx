import { Pencil, Plus, Trash2, Wheat } from 'lucide-react'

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
  INGREDIENTES_PAGE_SIZE,
  useIngredientesController,
  type AllergenFilter,
} from '../model/use-ingredientes-controller'

export function IngredientesPage() {
  const controller = useIngredientesController()

  return (
    <PageContainer size="xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Gestión de ingredientes
          </h1>
          <p className="text-sm text-ink-muted">
            Gestioná las materias primas y marcá cuáles son alérgenos.
          </p>
        </div>
        <Button onClick={controller.openCreate}>
          <Plus className="size-4" aria-hidden="true" />
          Nuevo ingrediente
        </Button>
      </div>

      <Card padding="sm" className="mt-6">
        <div className="max-w-xs">
          <Select
            id="alergenos-filter"
            label="Filtro"
            value={controller.filter}
            onChange={(e) => controller.handleFilterChange(e.target.value as AllergenFilter)}
          >
            <option value="all">Todos</option>
            <option value="true">Solo alérgenos</option>
            <option value="false">Sin alérgenos</option>
          </Select>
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
              Cargando ingredientes...
            </p>
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <Alert variant="error">No se pudieron cargar los ingredientes.</Alert>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <EmptyState
            icon={<Wheat className="size-10" />}
            title="No hay ingredientes todavía."
            description="Agregá ingredientes para poder asociarlos a los productos del catálogo."
          />
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <Table>
            <TableHead>
              <TableRow className="hover:bg-transparent">
                <TableHeaderCell>Ingrediente</TableHeaderCell>
                <TableHeaderCell>Es alérgeno</TableHeaderCell>
                <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {controller.items.map((ingredient) => (
                <TableRow key={ingredient.id}>
                  <TableCell className="font-medium text-ink">{ingredient.nombre}</TableCell>
                  <TableCell>
                    {ingredient.es_alergeno ? (
                      <Badge variant="warning">Alérgeno</Badge>
                    ) : (
                      <Badge variant="neutral">No</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => controller.openEdit(ingredient)}
                        aria-label={`Editar ${ingredient.nombre}`}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        <span className="sr-only">Editar</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger-700 hover:bg-danger-50 hover:text-danger-800"
                        onClick={() => controller.requestDelete(ingredient)}
                        aria-label={`Eliminar ${ingredient.nombre}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        <span className="sr-only">Eliminar</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>

      <div className="mt-4">
        <Pagination
          total={controller.total}
          skip={controller.skip}
          limit={INGREDIENTES_PAGE_SIZE}
          onPageChange={controller.goToSkip}
          itemLabel="ingredientes"
        />
      </div>

      <Modal
        isOpen={controller.mode !== null}
        onClose={controller.closeModal}
        title={controller.mode?.kind === 'edit' ? 'Editar ingrediente' : 'Nuevo ingrediente'}
      >
        <form className="flex flex-col gap-4" onSubmit={controller.handleSubmit} noValidate>
          {controller.formError ? (
            <Alert variant="error">{controller.formError}</Alert>
          ) : null}
          <Input
            label="Nombre"
            name="nombre"
            value={controller.nombre}
            onChange={(e) => controller.setNombre(e.target.value)}
            error={controller.fieldError ?? undefined}
            required
          />
          <Checkbox
            label="Es alérgeno"
            checked={controller.esAlergeno}
            onChange={(e) => controller.setEsAlergeno(e.target.checked)}
          />
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={controller.closeModal}>
              Cancelar
            </Button>
            <Button type="submit" loading={controller.isSaving}>
              {controller.mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear ingrediente'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        onConfirm={() => void controller.confirmDelete()}
        title="Eliminar ingrediente"
        description={`¿Seguro que querés eliminar el ingrediente "${controller.deleteTarget?.nombre ?? ''}"?`}
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        variant="danger"
        isPending={controller.isDeleting}
        error={controller.deleteTarget ? controller.actionError : null}
      />
    </PageContainer>
  )
}
