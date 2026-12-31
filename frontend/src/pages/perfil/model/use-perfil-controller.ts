import { useState } from 'react'
import { useInRouterContext } from 'react-router-dom'

import {
  useChangePassword,
  useProfile,
  useUpdateProfile,
  type ChangePasswordFormValues,
  type ProfileFormValues,
} from '@/features/profile'
import { isItemVisible, navItemForPath } from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'

export function usePerfilController() {
  const { data: profile, isLoading, isError } = useProfile()
  const updateProfileMutation = useUpdateProfile()
  const changePasswordMutation = useChangePassword()
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const inRouter = useInRouterContext()

  const [profileSuccess, setProfileSuccess] = useState(false)
  const [profileVersion, setProfileVersion] = useState(0)
  const [passwordSuccess, setPasswordSuccess] = useState(false)
  const [passwordFormVersion, setPasswordFormVersion] = useState(0)

  const direccionesNavItem = navItemForPath('/direcciones')
  const canManageAddresses =
    inRouter &&
    user !== null &&
    direccionesNavItem !== undefined &&
    isItemVisible(direccionesNavItem, user.roles)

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

  return {
    profile,
    isLoading,
    isError,
    canManageAddresses,
    profileSuccess,
    profileVersion,
    passwordSuccess,
    passwordFormVersion,
    updateProfileError: updateProfileMutation.error,
    isUpdatingProfile: updateProfileMutation.isPending,
    changePasswordError: changePasswordMutation.error,
    isChangingPassword: changePasswordMutation.isPending,
    handleProfileSubmit,
    handlePasswordSubmit,
  }
}
