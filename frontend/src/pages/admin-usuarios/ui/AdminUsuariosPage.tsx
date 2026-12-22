import { useEffect, useId, useState } from 'react'

import {
  ROLE_LABELS,
  ROLE_OPTIONS,
  RoleBadges,
  UserEditForm,
  UserStatusBadge,
  formatRegistrationDate,
  mapAdminUserError,
  useAdminUsers,
  useSetAdminUserStatus,
  useUpdateAdminUser,
} from '@/features/users-admin'
import type { AdminUser, AdminUserListParams, UpdateAdminUserPayload } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Button, Input, Modal, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

export function AdminUsuariosPage() {
  const rolFilterId = useId()

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [rol, setRol] = useState<Role | ''>('')
  const [skip, setSkip] = useState(0)
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null)
  const [statusUser, setStatusUser] = useState<AdminUser | null>(null)

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [search])

  useEffect(() => {
    setSkip(0)
  }, [rol, debouncedSearch])

  const params: AdminUserListParams = { skip, limit: PAGE_SIZE }
  if (debouncedSearch) {
    params.busqueda = debouncedSearch
  }
  if (rol) {
    params.rol = rol
  }

  const { data, isLoading, isError, error } = useAdminUsers(params)
  const updateMutation = useUpdateAdminUser()
  const statusMutation = useSetAdminUserStatus()

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total
  const listError = mapAdminUserError(error).form
  const statusDeactivating = statusUser?.activo ?? false
  const statusError = mapAdminUserError(statusMutation.error).form

  function openEdit(user: AdminUser) {
    updateMutation.reset()
    setEditingUser(user)
  }

  function closeEdit() {
    setEditingUser(null)
  }

  function openStatus(user: AdminUser) {
    statusMutation.reset()
    setStatusUser(user)
  }

  function closeStatus() {
    setStatusUser(null)
  }

  async function handleEditSubmit(values: UpdateAdminUserPayload) {
    if (!editingUser) {
      return
    }

    try {
      await updateMutation.mutateAsync({ id: editingUser.id, payload: values })
      setEditingUser(null)
    } catch {
      // The mutation error is rendered inside the edit form.
    }
  }

  async function handleStatusConfirm() {
    if (!statusUser) {
      return
    }

    try {
      await statusMutation.mutateAsync({ id: statusUser.id, activo: !statusUser.activo })
      setStatusUser(null)
    } catch {
      // The mutation error is rendered inside the confirmation modal.
    }
  }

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
            value={search}
            onChange={(event) => setSearch(event.target.value)}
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
            value={rol}
            onChange={(event) => setRol(event.target.value as Role | '')}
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
        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando usuarios...
            </p>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <p role="alert" className="text-sm text-red-700">
            {listError ?? 'Ocurrió un error inesperado.'}
          </p>
        ) : null}

        {!isLoading && !isError && data ? (
          <>
            {items.length === 0 ? (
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
                    {items.map((user) => (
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
                              onClick={() => openEdit(user)}
                            >
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant={user.activo ? 'danger' : 'primary'}
                              size="sm"
                              aria-label={`${user.activo ? 'Desactivar' : 'Activar'} usuario ${user.nombre} ${user.apellido}`}
                              onClick={() => openStatus(user)}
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
              <p className="text-sm text-slate-600">Total: {total} usuarios</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canPrev}
                  onClick={() => setSkip((current) => Math.max(0, current - PAGE_SIZE))}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canNext}
                  onClick={() => setSkip((current) => current + PAGE_SIZE)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <Modal isOpen={editingUser !== null} onClose={closeEdit} title="Editar usuario">
        {editingUser ? (
          <UserEditForm
            key={editingUser.id}
            initialValues={{
              nombre: editingUser.nombre,
              apellido: editingUser.apellido,
              email: editingUser.email,
              roles: editingUser.roles,
            }}
            onSubmit={handleEditSubmit}
            onCancel={closeEdit}
            error={updateMutation.error}
            isSubmitting={updateMutation.isPending}
          />
        ) : null}
      </Modal>

      <Modal
        isOpen={statusUser !== null}
        onClose={closeStatus}
        title={statusDeactivating ? 'Desactivar usuario' : 'Activar usuario'}
      >
        {statusUser ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-slate-700">
              {statusDeactivating
                ? `¿Seguro que querés desactivar a ${statusUser.nombre} ${statusUser.apellido}? Sus sesiones activas se revocarán y no podrá iniciar sesión.`
                : `¿Seguro que querés activar a ${statusUser.nombre} ${statusUser.apellido}? Podrá iniciar sesión nuevamente.`}
            </p>

            {statusError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {statusError}
              </p>
            ) : null}

            <div className="flex gap-3">
              <Button
                type="button"
                variant={statusDeactivating ? 'danger' : 'primary'}
                loading={statusMutation.isPending}
                onClick={() => void handleStatusConfirm()}
              >
                {statusDeactivating ? 'Desactivar' : 'Activar'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={closeStatus}
                disabled={statusMutation.isPending}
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
