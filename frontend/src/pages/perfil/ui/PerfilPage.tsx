import { useState } from 'react'

import {
  ChangePasswordForm,
  ProfileForm,
  useChangePassword,
  useProfile,
  useUpdateProfile,
} from '@/features/profile'
import type { ChangePasswordFormValues, ProfileFormValues } from '@/features/profile'
import { useAuthStore } from '@/shared/stores/auth-store'

export function PerfilPage() {
  const { data: profile, isLoading, isError, error } = useProfile()
  const updateProfileMutation = useUpdateProfile()
  const changePasswordMutation = useChangePassword()
  const setUser = useAuthStore((state) => state.setUser)

  const [profileSuccess, setProfileSuccess] = useState(false)
  const [profileVersion, setProfileVersion] = useState(0)
  const [passwordSuccess, setPasswordSuccess] = useState(false)
  const [passwordFormVersion, setPasswordFormVersion] = useState(0)

  const handleProfileSubmit = async (values: ProfileFormValues) => {
    setProfileSuccess(false)
    try {
      const updated = await updateProfileMutation.mutateAsync(values)
      setUser({
        id: updated.id,
        nombre: updated.nombre,
        email: updated.email,
        roles: updated.roles,
      })
      setProfileSuccess(true)
      setProfileVersion((version) => version + 1)
    } catch {
      // Error is handled by mutation state and mapped in ProfileForm
    }
  }

  const handlePasswordSubmit = async (values: ChangePasswordFormValues) => {
    setPasswordSuccess(false)
    try {
      await changePasswordMutation.mutateAsync(values)
      setPasswordSuccess(true)
      setPasswordFormVersion((version) => version + 1)
    } catch {
      // Error is handled by mutation state and mapped in ChangePasswordForm
    }
  }

  if (isLoading) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mi perfil</h1>
        <p className="mt-4 text-base text-slate-600">Cargando perfil...</p>
      </section>
    )
  }

  if (isError) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mi perfil</h1>
        <p role="alert" className="mt-4 text-base text-red-700">
          No se pudo cargar el perfil. Intentá de nuevo más tarde.
        </p>
      </section>
    )
  }

  if (!profile) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Mi perfil</h1>
        <p className="mt-4 text-base text-slate-600">No hay datos de perfil disponibles.</p>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-slate-900">Mi perfil</h1>

      <div className="mt-6 space-y-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-medium text-slate-900">Datos actuales</h2>
          <dl className="mt-4 space-y-2 text-sm text-slate-700">
            <div>
              <dt className="font-medium text-slate-900">Nombre</dt>
              <dd>{profile.nombre}</dd>
            </div>
            <div>
              <dt className="font-medium text-slate-900">Apellido</dt>
              <dd>{profile.apellido}</dd>
            </div>
            <div>
              <dt className="font-medium text-slate-900">Email</dt>
              <dd>{profile.email}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-medium text-slate-900">Editar datos</h2>
          <p className="mt-1 text-sm text-slate-600">Actualizá tu nombre, apellido o email.</p>
          {profileSuccess ? (
            <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Perfil actualizado correctamente.
            </p>
          ) : null}
          <div className="mt-4">
            <ProfileForm
              key={`${profile.id}-${profileVersion}`}
              initialValues={{
                nombre: profile.nombre,
                apellido: profile.apellido,
                email: profile.email,
              }}
              onSubmit={handleProfileSubmit}
              error={updateProfileMutation.error}
              isSubmitting={updateProfileMutation.isPending}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-medium text-slate-900">Cambiar contraseña</h2>
          <p className="mt-1 text-sm text-slate-600">Ingresá tu contraseña actual y la nueva.</p>
          {passwordSuccess ? (
            <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Contraseña actualizada correctamente.
            </p>
          ) : null}
          <div className="mt-4">
            <ChangePasswordForm
              key={passwordFormVersion}
              onSubmit={handlePasswordSubmit}
              error={changePasswordMutation.error}
              isSubmitting={changePasswordMutation.isPending}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
