import { ArrowRight, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'

import { ChangePasswordForm, ProfileForm } from '@/features/profile'
import { Alert, Badge, Card, PageContainer, Skeleton } from '@/shared/ui'

import { usePerfilController } from '../model/use-perfil-controller'

function getInitials(nombre: string, apellido: string): string {
  const first = nombre.trim().charAt(0)
  const last = apellido.trim().charAt(0)
  return `${first}${last}`.toUpperCase() || '?'
}

export function PerfilPage() {
  const controller = usePerfilController()
  const { profile } = controller

  if (controller.isLoading) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mi perfil
        </h1>
        <div aria-busy="true" className="mt-6 space-y-3">
          <p role="status" className="text-sm text-ink-muted">
            Cargando perfil...
          </p>
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </PageContainer>
    )
  }

  if (controller.isError) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mi perfil
        </h1>
        <Alert variant="error" className="mt-4">
          No se pudo cargar el perfil. Intentá de nuevo más tarde.
        </Alert>
      </PageContainer>
    )
  }

  if (!profile) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mi perfil
        </h1>
        <p className="mt-4 text-sm text-ink-muted">No hay datos de perfil disponibles.</p>
      </PageContainer>
    )
  }

  return (
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mi perfil
        </h1>
        <p className="text-sm text-ink-muted">
          Revisá tus datos personales y administrá la seguridad de tu cuenta.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <div
                aria-hidden="true"
                className="flex size-20 items-center justify-center rounded-full border border-border bg-surface-warm font-display text-2xl font-bold text-brand-700"
              >
                {getInitials(profile.nombre, profile.apellido)}
              </div>
              <div className="space-y-2">
                <p className="font-display text-lg font-semibold text-ink">
                  {`${profile.nombre} ${profile.apellido}`.trim()}
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {profile.roles.map((role) => (
                    <Badge key={role} variant="brand">
                      {role}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h2 className="text-sm font-semibold text-ink">Datos actuales</h2>
              <dl className="mt-3 space-y-2.5 text-sm">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                    Nombre
                  </dt>
                  <dd className="mt-0.5 text-ink">{profile.nombre}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                    Apellido
                  </dt>
                  <dd className="mt-0.5 text-ink">{profile.apellido}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                    Email
                  </dt>
                  <dd className="mt-0.5 break-all text-ink">{profile.email}</dd>
                </div>
              </dl>
            </div>

            {controller.canManageAddresses ? (
              <div className="border-t border-border pt-4">
                <Link
                  to="/direcciones"
                  className="inline-flex w-full items-center justify-between rounded-lg border border-border bg-surface-warm/60 px-3.5 py-2.5 text-sm font-medium text-brand-700 transition-colors hover:border-brand-300 hover:bg-surface-warm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <span className="inline-flex items-center gap-2">
                    <MapPin className="size-4 shrink-0" aria-hidden="true" />
                    Gestionar mis direcciones
                  </span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </Card>
        </aside>

        <div className="space-y-6 lg:col-span-8">
          <Card padding="lg">
            <h2 className="font-display text-lg font-semibold text-ink">Editar datos</h2>
            <p className="mt-1 text-sm text-ink-muted">Actualizá tu nombre, apellido o email.</p>
            {controller.profileSuccess ? (
              <Alert variant="success" className="mt-4">
                Perfil actualizado correctamente.
              </Alert>
            ) : null}
            <div className="mt-4">
              <ProfileForm
                key={`${profile.id}-${controller.profileVersion}`}
                initialValues={{
                  nombre: profile.nombre,
                  apellido: profile.apellido,
                  email: profile.email,
                }}
                onSubmit={controller.handleProfileSubmit}
                error={controller.updateProfileError}
                isSubmitting={controller.isUpdatingProfile}
              />
            </div>
          </Card>

          <Card padding="lg">
            <h2 className="font-display text-lg font-semibold text-ink">Cambiar contraseña</h2>
            <p className="mt-1 text-sm text-ink-muted">Ingresá tu contraseña actual y la nueva.</p>
            {controller.passwordSuccess ? (
              <Alert variant="success" className="mt-4">
                Contraseña actualizada correctamente.
              </Alert>
            ) : null}
            <div className="mt-4">
              <ChangePasswordForm
                key={controller.passwordFormVersion}
                onSubmit={controller.handlePasswordSubmit}
                error={controller.changePasswordError}
                isSubmitting={controller.isChangingPassword}
              />
            </div>
          </Card>
        </div>
      </div>
    </PageContainer>
  )
}
