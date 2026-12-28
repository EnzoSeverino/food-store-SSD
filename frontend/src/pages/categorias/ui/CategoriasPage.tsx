import { FolderTree, Plus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { CategorySelect, CategoryTree } from '@/features/categories'
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageContainer,
  Skeleton,
} from '@/shared/ui'

import { useCategoriasController } from '../model/use-categorias-controller'

export function CategoriasPage() {
  const controller = useCategoriasController()
  const panelRef = useRef<HTMLElement | null>(null)
  const nombreInputRef = useRef<HTMLInputElement | null>(null)

  const panelKey =
    controller.mode === null
      ? null
      : controller.mode.kind === 'edit'
        ? `edit-${controller.mode.node.id}`
        : `create-${controller.mode.parentId ?? 'root'}`

  useEffect(() => {
    if (!panelKey) return
    if (typeof panelRef.current?.scrollIntoView === 'function') {
      panelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
    nombreInputRef.current?.focus()
  }, [panelKey])

  return (
    <PageContainer size="xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Gestión de categorías
          </h1>
          <p className="text-sm text-ink-muted">
            Organizá la jerarquía de categorías del catálogo.
          </p>
        </div>
        <Button onClick={() => controller.openCreate(null)}>
          <Plus className="size-4" aria-hidden="true" />
          Nueva categoría
        </Button>
      </div>

      {controller.actionError && !controller.deleteTarget ? (
        <Alert variant="error" className="mt-5">
          {controller.actionError}
        </Alert>
      ) : null}

      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Card padding="md">
            {controller.isLoading ? (
              <div aria-busy="true" className="space-y-3">
                <p role="status" className="text-sm text-ink-muted">
                  Cargando categorías...
                </p>
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            ) : null}

            {!controller.isLoading && controller.isError ? (
              <Alert variant="error">No se pudieron cargar las categorías.</Alert>
            ) : null}

            {!controller.isLoading && !controller.isError ? (
              <CategoryTree
                nodes={controller.categories}
                selectedId={controller.selectedCategoryId}
                onEdit={controller.openEdit}
                onDelete={controller.requestDelete}
                onAddChild={(node) => controller.openCreate(node.id)}
              />
            ) : null}
          </Card>
        </div>

        <aside ref={panelRef} className="lg:sticky lg:top-24 lg:col-span-4">
          <Card padding="md">
            {controller.mode === null ? (
              <EmptyState
                className="border-0 bg-transparent px-2 py-6"
                icon={<FolderTree className="size-10" />}
                title="Panel de edición"
                description="Seleccioná una categoría del árbol para editarla o creá una nueva categoría raíz."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => controller.openCreate(null)}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Crear categoría raíz
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                  <h2 className="font-display text-lg font-semibold text-ink">
                    {controller.mode.kind === 'edit'
                      ? `Editar categoría: ${controller.mode.node.nombre}`
                      : 'Nueva categoría'}
                  </h2>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={controller.closeModal}
                    aria-label="Cerrar panel de edición"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>

                <form className="flex flex-col gap-4" onSubmit={controller.handleSubmit} noValidate>
                  {controller.formError ? (
                    <Alert variant="error">{controller.formError}</Alert>
                  ) : null}

                  <Input
                    ref={nombreInputRef}
                    label="Nombre"
                    name="nombre"
                    value={controller.nombre}
                    onChange={(e) => controller.setNombre(e.target.value)}
                    error={controller.fieldError ?? undefined}
                    required
                  />

                  <CategorySelect
                    id="categoria-padre"
                    name="padre_id"
                    label="Categoría padre"
                    value={controller.padreId}
                    onChange={controller.setPadreId}
                    categories={controller.parentOptions}
                    error={controller.parentFieldError ?? undefined}
                    includeEmptyOption
                    emptyOptionLabel="Sin categoría padre (raíz)"
                  />

                  <div className="flex justify-end gap-2 border-t border-border pt-4">
                    <Button type="button" variant="secondary" onClick={controller.closeModal}>
                      Cancelar
                    </Button>
                    <Button type="submit" loading={controller.isSaving}>
                      {controller.mode.kind === 'edit' ? 'Guardar cambios' : 'Crear categoría'}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        onConfirm={() => void controller.confirmDelete()}
        title="Eliminar categoría"
        description={`¿Seguro que querés eliminar la categoría "${controller.deleteTarget?.nombre ?? ''}"?`}
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        variant="danger"
        isPending={controller.isDeleting}
        error={controller.deleteTarget ? controller.actionError : null}
      />
    </PageContainer>
  )
}
