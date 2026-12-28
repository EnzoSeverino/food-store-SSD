import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react'

import { AddressForm } from '@/features/addresses'
import { formatAddress } from '@/shared/lib'
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageContainer,
  Skeleton,
} from '@/shared/ui'

import { useDireccionesController } from '../model/use-direcciones-controller'

export function DireccionesPage() {
  const controller = useDireccionesController()

  if (controller.isLoading) {
    return (
      <PageContainer size="lg">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mis direcciones
        </h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            Cargando direcciones...
          </p>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </PageContainer>
    )
  }

  if (controller.isError) {
    return (
      <PageContainer size="lg">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mis direcciones
        </h1>
        <Alert variant="error" className="mt-4">
          No se pudieron cargar las direcciones. Intentá de nuevo más tarde.
        </Alert>
      </PageContainer>
    )
  }

  return (
    <PageContainer size="lg">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Mis direcciones
          </h1>
          <p className="text-sm text-ink-muted">
            Administrá tus direcciones de entrega y elegí una predeterminada.
          </p>
        </div>
        {!controller.showCreate ? (
          <Button type="button" onClick={controller.openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            Agregar dirección
          </Button>
        ) : null}
      </div>

      {controller.successMessage ? (
        <Alert variant="success" className="mt-4">
          {controller.successMessage}
        </Alert>
      ) : null}
      {controller.actionError ? (
        <Alert variant="error" className="mt-4">
          {controller.actionError}
        </Alert>
      ) : null}

      {controller.showCreate ? (
        <Card padding="lg" className="mt-6">
          <h2 className="font-display text-lg font-semibold text-ink">Nueva dirección</h2>
          <div className="mt-4">
            <AddressForm
              isSubmitting={controller.isCreating}
              error={controller.createError}
              onCancel={controller.cancelCreate}
              onSubmit={controller.submitCreate}
            />
          </div>
        </Card>
      ) : null}

      <div className="mt-6 space-y-4">
        {controller.items.length === 0 && !controller.showCreate ? (
          <EmptyState
            icon={<MapPin className="size-10" />}
            title="No tenés direcciones guardadas."
            description="Agregá una dirección para usarla en tus pedidos."
          />
        ) : null}

        {controller.items.map((address) => (
          <Card key={address.id} padding="md">
            {controller.editingId === address.id ? (
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">Editar dirección</h2>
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
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-warm text-brand-700"
                  >
                    <MapPin className="size-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-base font-medium text-ink">{formatAddress(address)}</p>
                    {address.es_principal ? (
                      <Badge variant="success" className="mt-1.5">
                        Predeterminada
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!address.es_principal ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={controller.busy}
                      onClick={() => void controller.markPrincipal(address.id)}
                    >
                      <Star className="size-4" aria-hidden="true" />
                      Marcar predeterminada
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={controller.busy}
                    onClick={() => controller.openEdit(address.id)}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={controller.busy}
                    onClick={() => controller.requestDelete(address)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Eliminar
                  </Button>
                </div>
              </div>
            )}
          </Card>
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
    </PageContainer>
  )
}
