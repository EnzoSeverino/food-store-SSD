import { AddressForm } from '@/features/addresses'
import { formatAddress } from '@/shared/lib'
import { Button, ConfirmDialog } from '@/shared/ui'

import { useDireccionesController } from '../model/use-direcciones-controller'

export function DireccionesPage() {
  const controller = useDireccionesController()

  if (controller.isLoading) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        <p className="mt-4 text-base text-slate-600">Cargando direcciones...</p>
      </section>
    )
  }

  if (controller.isError) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        <p role="alert" className="mt-4 text-base text-red-700">
          No se pudieron cargar las direcciones. Intentá de nuevo más tarde.
        </p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        {!controller.showCreate ? (
          <Button type="button" onClick={controller.openCreate}>
            Agregar dirección
          </Button>
        ) : null}
      </div>

      {controller.successMessage ? (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {controller.successMessage}
        </p>
      ) : null}
      {controller.actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {controller.actionError}
        </p>
      ) : null}

      {controller.showCreate ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-medium text-slate-900">Nueva dirección</h2>
          <div className="mt-4">
            <AddressForm
              isSubmitting={controller.isCreating}
              error={controller.createError}
              onCancel={controller.cancelCreate}
              onSubmit={controller.submitCreate}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-6 space-y-4">
        {controller.items.length === 0 && !controller.showCreate ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
            <p className="font-medium text-slate-900">No tenés direcciones guardadas.</p>
            <p className="mt-1 text-sm">Agregá una dirección para usarla en tus pedidos.</p>
          </div>
        ) : null}

        {controller.items.map((address) => (
          <div key={address.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            {controller.editingId === address.id ? (
              <div>
                <h2 className="text-lg font-medium text-slate-900">Editar dirección</h2>
                <div className="mt-4">
                  <AddressForm
                    initialValues={{
                      calle: address.calle,
                      numero: address.numero,
                      piso_departamento: address.piso_departamento ?? '',
                      ciudad: address.ciudad,
                      codigo_postal: address.codigo_postal,
                    }}
                    submitLabel="Guardar cambios"
                    isSubmitting={controller.isUpdating}
                    error={controller.updateError}
                    onCancel={controller.cancelEdit}
                    onSubmit={(values) => controller.submitEdit(address.id, values)}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-base font-medium text-slate-900">{formatAddress(address)}</p>
                  {address.es_principal ? (
                    <span className="mt-2 inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
                      Predeterminada
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!address.es_principal ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={controller.busy}
                      onClick={() => void controller.markPrincipal(address.id)}
                    >
                      Marcar predeterminada
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={controller.busy}
                    onClick={() => controller.openEdit(address.id)}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={controller.busy}
                    onClick={() => controller.requestDelete(address)}
                  >
                    Eliminar
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <ConfirmDialog
        isOpen={controller.deleteTarget !== null}
        onClose={controller.cancelDelete}
        title="Eliminar dirección"
        description={
          controller.deleteTarget
            ? `¿Seguro que querés eliminar "${formatAddress(controller.deleteTarget)}"?`
            : '¿Seguro que querés eliminar esta dirección?'
        }
        confirmLabel="Eliminar"
        isPending={controller.isDeleting}
        onConfirm={() => void controller.confirmDelete()}
      />
    </section>
  )
}
