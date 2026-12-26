import { useState } from 'react'

import {
  AddressForm,
  useAddresses,
  useCreateAddress,
  useDeleteAddress,
  useSetPrincipalAddress,
  useUpdateAddress,
} from '@/features/addresses'
import type { Address } from '@/shared/api'
import { formatAddress } from '@/shared/lib'
import { Button, ConfirmDialog } from '@/shared/ui'

export function DireccionesPage() {
  const { data: addresses, isLoading, isError } = useAddresses()
  const createMutation = useCreateAddress()
  const updateMutation = useUpdateAddress()
  const deleteMutation = useDeleteAddress()
  const setPrincipalMutation = useSetPrincipalAddress()

  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Address | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const busy = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending || setPrincipalMutation.isPending

  if (isLoading) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        <p className="mt-4 text-base text-slate-600">Cargando direcciones...</p>
      </section>
    )
  }

  if (isError) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        <p role="alert" className="mt-4 text-base text-red-700">
          No se pudieron cargar las direcciones. Intentá de nuevo más tarde.
        </p>
      </section>
    )
  }

  const items = addresses ?? []

  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">Mis direcciones</h1>
        {!showCreate ? (
          <Button type="button" onClick={() => { setShowCreate(true); setEditingId(null); setSuccessMessage(null); }}>
            Agregar dirección
          </Button>
        ) : null}
      </div>

      {successMessage ? (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {successMessage}
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      {showCreate ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-medium text-slate-900">Nueva dirección</h2>
          <div className="mt-4">
            <AddressForm
              isSubmitting={createMutation.isPending}
              error={createMutation.error}
              onCancel={() => { setShowCreate(false); createMutation.reset(); }}
              onSubmit={async (values) => {
                setActionError(null)
                try {
                  await createMutation.mutateAsync(values)
                  setShowCreate(false)
                  setSuccessMessage('Dirección guardada correctamente.')
                } catch {
                  /* mapped by form */
                }
              }}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-6 space-y-4">
        {items.length === 0 && !showCreate ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
            <p className="font-medium text-slate-900">No tenés direcciones guardadas.</p>
            <p className="mt-1 text-sm">Agregá una dirección para usarla en tus pedidos.</p>
          </div>
        ) : null}

        {items.map((address) => (
          <div key={address.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            {editingId === address.id ? (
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
                    isSubmitting={updateMutation.isPending}
                    error={updateMutation.error}
                    onCancel={() => { setEditingId(null); updateMutation.reset(); }}
                    onSubmit={async (values) => {
                      setActionError(null)
                      try {
                        await updateMutation.mutateAsync({ id: address.id, payload: values })
                        setEditingId(null)
                        setSuccessMessage('Dirección actualizada correctamente.')
                      } catch {
                        /* mapped by form */
                      }
                    }}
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
                      disabled={busy}
                      onClick={async () => {
                        setActionError(null); setSuccessMessage(null)
                        try {
                          await setPrincipalMutation.mutateAsync(address.id)
                          setSuccessMessage('Dirección predeterminada actualizada.')
                        } catch {
                          setActionError('No se pudo marcar la dirección como predeterminada.')
                        }
                      }}
                    >
                      Marcar predeterminada
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => { setEditingId(address.id); setShowCreate(false); setSuccessMessage(null); setActionError(null); }}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      setActionError(null)
                      setSuccessMessage(null)
                      setDeleteTarget(address)
                    }}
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
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar dirección"
        description={
          deleteTarget
            ? `¿Seguro que querés eliminar "${formatAddress(deleteTarget)}"?`
            : '¿Seguro que querés eliminar esta dirección?'
        }
        confirmLabel="Eliminar"
        isPending={deleteMutation.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          setActionError(null)
          setSuccessMessage(null)
          try {
            await deleteMutation.mutateAsync(deleteTarget.id)
            setDeleteTarget(null)
            setSuccessMessage('Dirección eliminada.')
          } catch {
            setDeleteTarget(null)
            setActionError('No se pudo eliminar la dirección.')
          }
        }}
      />
    </section>
  )
}
