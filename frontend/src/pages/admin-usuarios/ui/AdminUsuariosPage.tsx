import { Users } from 'lucide-react'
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
import {
  Alert,
  Button,
  Card,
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
  ADMIN_USUARIOS_PAGE_SIZE,
  useAdminUsuariosController,
} from '../model/use-admin-usuarios-controller'

function initialsFor(nombre: string, apellido: string): string {
  const first = nombre.trim().charAt(0)
  const last = apellido.trim().charAt(0)
  return `${first}${last}`.toUpperCase() || 'U'
}

export function AdminUsuariosPage() {
  const rolFilterId = useId()
  const controller = useAdminUsuariosController()

  return (
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Usuarios
        </h1>
        <p className="text-sm text-ink-muted">
          Listá usuarios, editá sus datos y roles, y activá o desactivá sus cuentas.
        </p>
      </div>

      <Card padding="sm" className="mt-6">
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Input
              label="Buscar usuario"
              name="busqueda"
              type="search"
              value={controller.search}
              onChange={(event) => controller.setSearch(event.target.value)}
              placeholder="Ej: Ada o ada@example.com"
              hint="Nombre, apellido o email."
            />
          </div>

          <div className="lg:col-span-4">
            <Select
              id={rolFilterId}
              label="Rol"
              value={controller.rol}
              onChange={(event) => controller.setRol(event.target.value as Role | '')}
            >
              <option value="">Todos</option>
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div className="mt-6 space-y-4">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando usuarios...
            </p>
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <Alert variant="error">
            {controller.listError ?? 'Ocurrió un error inesperado.'}
          </Alert>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.hasData ? (
          <>
            {controller.items.length === 0 ? (
              <EmptyState
                icon={<Users className="size-10" />}
                title="No hay usuarios para mostrar."
                description="Ajustá la búsqueda o el filtro de rol."
              />
            ) : (
              <Table>
                <TableHead>
                  <TableRow className="hover:bg-transparent">
                    <TableHeaderCell>Usuario</TableHeaderCell>
                    <TableHeaderCell>Email</TableHeaderCell>
                    <TableHeaderCell>Roles</TableHeaderCell>
                    <TableHeaderCell>Registro</TableHeaderCell>
                    <TableHeaderCell>Estado</TableHeaderCell>
                    <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {controller.items.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-warm text-xs font-semibold text-brand-700"
                          >
                            {initialsFor(user.nombre, user.apellido)}
                          </span>
                          <span className="font-medium text-ink">
                            {`${user.nombre} ${user.apellido}`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-ink-muted">{user.email}</TableCell>
                      <TableCell>
                        <RoleBadges roles={user.roles} />
                      </TableCell>
                      <TableCell className="tabular-nums text-ink-muted">
                        <time dateTime={user.created_at}>
                          {formatRegistrationDate(user.created_at)}
                        </time>
                      </TableCell>
                      <TableCell>
                        <UserStatusBadge activo={user.activo} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-2">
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
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <Pagination
              total={controller.total}
              skip={controller.skip}
              limit={ADMIN_USUARIOS_PAGE_SIZE}
              onPageChange={controller.goToSkip}
              itemLabel="usuarios"
            />
          </>
        ) : null}
      </div>

      <Modal
        isOpen={controller.editingUser !== null}
        onClose={controller.closeEdit}
        title="Editar usuario"
      >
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

      <ConfirmDialog
        isOpen={controller.statusUser !== null}
        onClose={controller.closeStatus}
        onConfirm={() => void controller.handleStatusConfirm()}
        title={controller.statusDeactivating ? 'Desactivar usuario' : 'Activar usuario'}
        description={
          controller.statusUser
            ? controller.statusDeactivating
              ? `¿Seguro que querés desactivar a ${controller.statusUser.nombre} ${controller.statusUser.apellido}? Sus sesiones activas se revocarán y no podrá iniciar sesión.`
              : `¿Seguro que querés activar a ${controller.statusUser.nombre} ${controller.statusUser.apellido}? Podrá iniciar sesión nuevamente.`
            : ''
        }
        confirmLabel={controller.statusDeactivating ? 'Desactivar' : 'Activar'}
        cancelLabel="Cancelar"
        variant={controller.statusDeactivating ? 'danger' : 'primary'}
        isPending={controller.isUpdatingStatus}
        error={controller.statusError}
      />
    </PageContainer>
  )
}
