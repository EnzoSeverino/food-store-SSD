import { useId } from 'react'

import {
  ROLE_LABELS,
  ROLE_OPTIONS,
  RoleBadges,
  UserEditForm,
  UserStatusBadge,
  formatRegistrationDate,
} from '@/features/users-admin'
import type { Role } from '@/shared/stores/auth-store'
import { Button, Input, Modal, Skeleton } from '@/shared/ui'

import { useAdminUsuariosController } from '../model/use-admin-usuarios-controller'

export function AdminUsuariosPage() {
  const rolFilterId = useId()
  const controller = useAdminUsuariosController()

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Usuarios</h1>
        <p className="mt-2 text-sm text-slate-600">
          Listá usuarios, editá sus datos y roles, y activá o desactivá sus cuentas.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="w-72">
          <Input
            label="Buscar usuario"
            name="busqueda"
            value={controller.search}
            onChange={(event) => controller.setSearch(event.target.value)}
            placeholder="Ej: Ada o ada@example.com"
            hint="Nombre, apellido o email."
          />
        </div>

        <div className="w-56">
          <label htmlFor={rolFilterId} className="block text-sm font-medium text-slate-800">
            Rol
          </label>
          <select
            id={rolFilterId}
            value={controller.rol}
            onChange={(event) => controller.setRol(event.target.value as Role | '')}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <option value="">Todos</option>
            {ROLE_OPTIONS.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando usuarios...
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {controller.listError ?? 'Ocurrió un error inesperado.'}
          </p>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.hasData ? (
          <>
            {controller.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-700">
                No hay usuarios para mostrar.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Usuario
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Email
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Roles
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Registro
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Estado
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {controller.items.map((user) => (
                      <tr key={user.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {`${user.nombre} ${user.apellido}`}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{user.email}</td>
                        <td className="px-4 py-3">
                          <RoleBadges roles={user.roles} />
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <time dateTime={user.created_at}>
                            {formatRegistrationDate(user.created_at)}
                          </time>
                        </td>
                        <td className="px-4 py-3">
                          <UserStatusBadge activo={user.activo} />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              aria-label={`Editar usuario ${user.nombre} ${user.apellido}`}
                              onClick={() => controller.openEdit(user)}
                            >
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant={user.activo ? 'danger' : 'primary'}
                              size="sm"
                              aria-label={`${user.activo ? 'Desactivar' : 'Activar'} usuario ${user.nombre} ${user.apellido}`}
                              onClick={() => controller.openStatus(user)}
                            >
                              {user.activo ? 'Desactivar' : 'Activar'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">Total: {controller.total} usuarios</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!controller.canPrev}
                  onClick={controller.goPrev}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!controller.canNext}
                  onClick={controller.goNext}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <Modal isOpen={controller.editingUser !== null} onClose={controller.closeEdit} title="Editar usuario">
        {controller.editingUser ? (
          <UserEditForm
            key={controller.editingUser.id}
            initialValues={{
              nombre: controller.editingUser.nombre,
              apellido: controller.editingUser.apellido,
              email: controller.editingUser.email,
              roles: controller.editingUser.roles,
            }}
            onSubmit={controller.handleEditSubmit}
            onCancel={controller.closeEdit}
            error={controller.updateError}
            isSubmitting={controller.isUpdating}
          />
        ) : null}
      </Modal>

      <Modal
        isOpen={controller.statusUser !== null}
        onClose={controller.closeStatus}
        title={controller.statusDeactivating ? 'Desactivar usuario' : 'Activar usuario'}
      >
        {controller.statusUser ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-slate-700">
              {controller.statusDeactivating
                ? `¿Seguro que querés desactivar a ${controller.statusUser.nombre} ${controller.statusUser.apellido}? Sus sesiones activas se revocarán y no podrá iniciar sesión.`
                : `¿Seguro que querés activar a ${controller.statusUser.nombre} ${controller.statusUser.apellido}? Podrá iniciar sesión nuevamente.`}
            </p>

            {controller.statusError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {controller.statusError}
              </p>
            ) : null}

            <div className="flex gap-3">
              <Button
                type="button"
                variant={controller.statusDeactivating ? 'danger' : 'primary'}
                loading={controller.isUpdatingStatus}
                onClick={() => void controller.handleStatusConfirm()}
              >
                {controller.statusDeactivating ? 'Desactivar' : 'Activar'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={controller.closeStatus}
                disabled={controller.isUpdatingStatus}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  )
}
