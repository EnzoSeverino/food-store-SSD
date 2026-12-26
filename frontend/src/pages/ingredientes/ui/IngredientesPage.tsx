import { Button, Input, Modal } from '@/shared/ui'

import {
  useIngredientesController,
  type AllergenFilter,
} from '../model/use-ingredientes-controller'

export function IngredientesPage() {
  const controller = useIngredientesController()

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Ingredientes</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná los ingredientes y marcá cuáles son alérgenos.</p>
        </div>
        <Button onClick={controller.openCreate}>Nuevo ingrediente</Button>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <label htmlFor="alergenos-filter" className="text-sm font-medium text-slate-700">
          Filtro
        </label>
        <select
          id="alergenos-filter"
          value={controller.filter}
          onChange={(e) => controller.handleFilterChange(e.target.value as AllergenFilter)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <option value="all">Todos</option>
          <option value="true">Solo alérgenos</option>
          <option value="false">Sin alérgenos</option>
        </select>
      </div>

      {controller.actionError && !controller.deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {controller.actionError}
        </p>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {controller.isLoading ? <p className="p-4 text-sm text-slate-600">Cargando ingredientes...</p> : null}
        {controller.isError ? (
          <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los ingredientes.</p>
        ) : null}
        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <p className="p-4 text-sm text-slate-600">No hay ingredientes todavía.</p>
        ) : null}
        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <ul className="divide-y divide-slate-200">
            {controller.items.map((ingredient) => (
              <li key={ingredient.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="truncate text-sm font-medium text-slate-900">{ingredient.nombre}</span>
                  {ingredient.es_alergeno ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      Alérgeno
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => controller.openEdit(ingredient)} aria-label={`Editar ${ingredient.nombre}`}>
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => controller.requestDelete(ingredient)}
                    aria-label={`Eliminar ${ingredient.nombre}`}
                  >
                    Eliminar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>
          {controller.total === 0
            ? '0 resultados'
            : `Mostrando ${controller.skip + 1}-${Math.min(controller.skip + controller.items.length, controller.total)} de ${controller.total}`}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!controller.canPrev}
            onClick={controller.goPrev}
          >
            Anterior
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!controller.canNext}
            onClick={controller.goNext}
          >
            Siguiente
          </Button>
        </div>
      </div>

      <Modal
        isOpen={controller.mode !== null}
        onClose={controller.closeModal}
        title={controller.mode?.kind === 'edit' ? 'Editar ingrediente' : 'Nuevo ingrediente'}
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
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={controller.esAlergeno}
              onChange={(e) => controller.setEsAlergeno(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Es alérgeno
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={controller.closeModal}>
              Cancelar
            </Button>
            <Button type="submit" loading={controller.isSaving}>
              {controller.mode?.kind === 'edit' ? 'Guardar cambios' : 'Crear ingrediente'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        title="Eliminar ingrediente"
      >
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar el ingrediente <span className="font-medium">{controller.deleteTarget?.nombre}</span>?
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
