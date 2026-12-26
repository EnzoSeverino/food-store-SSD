import { formatPrice } from '@/shared/lib'
import { Button, Input, Modal, Skeleton } from '@/shared/ui'

import { useGestionProductosController } from '../model/use-gestion-productos-controller'
import { ProductForm } from './ProductForm'

export function GestionProductosPage() {
  const controller = useGestionProductosController()

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Productos</h1>
          <p className="mt-2 text-sm text-slate-600">Gestioná el catálogo de productos, sus categorías e ingredientes.</p>
        </div>
        <Button onClick={controller.openCreate}>Nuevo producto</Button>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <div className="min-w-[16rem] flex-1">
          <Input
            label="Buscar"
            name="busqueda"
            value={controller.search}
            onChange={(e) => controller.setSearch(e.target.value)}
            placeholder="Nombre del producto"
          />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={controller.includeDeleted}
            onChange={(e) => controller.setIncludeDeleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Incluir eliminados
        </label>
      </div>

      {controller.actionError && !controller.deleteTarget ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {controller.actionError}
        </p>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {controller.isLoading ? <div className="p-4"><Skeleton className="h-10 w-full" /></div> : null}
        {controller.isError ? <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los productos.</p> : null}
        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <p className="p-4 text-sm text-slate-600">No hay productos.</p>
        ) : null}
        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Nombre</th>
                  <th className="px-4 py-3 font-medium">Precio</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {controller.items.map((product) => (
                  <tr key={product.id} className={product.deleted_at ? 'bg-slate-50 text-slate-500' : ''}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{product.nombre}</div>
                      <div className="max-w-md truncate text-xs text-slate-500">{product.descripcion}</div>
                    </td>
                    <td className="px-4 py-3">{formatPrice(product.precio_base)}</td>
                    <td className="px-4 py-3">{product.stock_cantidad}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${product.disponible ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                          {product.disponible ? 'Disponible' : 'No disponible'}
                        </span>
                        {product.deleted_at ? (
                          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Eliminado</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => controller.openEdit(product)} aria-label={`Editar ${product.nombre}`} disabled={Boolean(product.deleted_at)}>
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => controller.requestDelete(product)}
                          aria-label={`Eliminar ${product.nombre}`}
                          disabled={Boolean(product.deleted_at)}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>
          {controller.total === 0
            ? '0 resultados'
            : `Mostrando ${controller.skip + 1}-${Math.min(controller.skip + controller.items.length, controller.total)} de ${controller.total}`}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!controller.canPrev} onClick={controller.goPrev}>Anterior</Button>
          <Button size="sm" variant="secondary" disabled={!controller.canNext} onClick={controller.goNext}>Siguiente</Button>
        </div>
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

      <Modal isOpen={controller.deleteTarget !== null} onClose={controller.cancelDelete} title="Eliminar producto">
        <p className="text-sm text-slate-700">
          ¿Seguro que querés eliminar el producto <span className="font-medium">{controller.deleteTarget?.nombre}</span>?
        </p>
        {controller.actionError && controller.deleteTarget ? (
          <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{controller.actionError}</p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={controller.cancelDelete}>Cancelar</Button>
          <Button type="button" variant="danger" loading={controller.isDeleting} onClick={() => void controller.confirmDelete()}>Eliminar</Button>
        </div>
      </Modal>
    </section>
  )
}
