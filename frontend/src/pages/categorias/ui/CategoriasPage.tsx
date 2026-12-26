import { CategorySelect, CategoryTree } from '@/features/categories'
import { Button, Input, Modal } from '@/shared/ui'

import { useCategoriasController } from '../model/use-categorias-controller'

export function CategoriasPage() {
  const controller = useCategoriasController()

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Categorías</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná la jerarquía de categorías del catálogo.</p>
        </div>
        <Button onClick={() => controller.openCreate(null)}>Nueva categoría</Button>
      </div>

      {controller.actionError && !controller.deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {controller.actionError}
        </p>
      ) : null}

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
        {controller.isLoading ? <p className="text-sm text-slate-600">Cargando categorías...</p> : null}
        {controller.isError ? (
          <p role="alert" className="text-sm text-red-700">No se pudieron cargar las categorías.</p>
        ) : null}
        {!controller.isLoading && !controller.isError ? (
          <CategoryTree
            nodes={controller.categories}
            onEdit={controller.openEdit}
            onDelete={controller.requestDelete}
            onAddChild={(node) => controller.openCreate(node.id)}
          />
        ) : null}
      </div>

      <Modal
        isOpen={controller.mode !== null}
        onClose={controller.closeModal}
        title={controller.mode?.kind === 'edit' ? 'Editar categoría' : 'Nueva categoría'}
      >
        <form className="flex flex-col gap-4" onSubmit={controller.handleSubmit} noValidate>
          {controller.formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {controller.formError}
            </p>
          ) : null}
          <Input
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
            includeEmptyOption
            emptyOptionLabel="Sin categoría padre (raíz)"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={controller.closeModal}>
              Cancelar
            </Button>
            <Button type="submit" loading={controller.isSaving}>
              {controller.mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear categoría'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        title="Eliminar categoría"
      >
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar la categoría <span className="font-medium">{controller.deleteTarget?.nombre}</span>?
        </p>
        {controller.actionError && controller.deleteTarget ? (
          <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {controller.actionError}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={controller.cancelDelete}>
            Cancelar
          </Button>
          <Button type="button" variant="danger" loading={controller.isDeleting} onClick={() => void controller.confirmDelete()}>
            Eliminar
          </Button>
        </div>
      </Modal>
    </section>
  )
}
