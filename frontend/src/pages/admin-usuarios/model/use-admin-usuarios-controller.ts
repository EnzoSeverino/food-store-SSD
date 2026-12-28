import { useState } from 'react'

import {
  mapAdminUserError,
  useAdminUsers,
  useSetAdminUserStatus,
  useUpdateAdminUser,
} from '@/features/users-admin'
import type { AdminUser, AdminUserListParams, UpdateAdminUserPayload } from '@/shared/api'
import { useDebouncedValue, usePaginatedSkip } from '@/shared/lib'
import type { Role } from '@/shared/stores/auth-store'

export const ADMIN_USUARIOS_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

export function useAdminUsuariosController() {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS)
  const [rol, setRolState] = useState<Role | ''>('')
  const filterKey = `${debouncedSearch}|${rol}`
  const [skip, setSkip] = usePaginatedSkip(filterKey)
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null)
  const [statusUser, setStatusUser] = useState<AdminUser | null>(null)

  function setRol(next: Role | '') {
    setRolState(next)
    setSkip(0)
  }

  const params: AdminUserListParams = { skip, limit: ADMIN_USUARIOS_PAGE_SIZE }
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
  const canNext = skip + ADMIN_USUARIOS_PAGE_SIZE < total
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

  return {
    search,
    setSearch,
    rol,
    setRol,
    items,
    total,
    skip,
    hasData: Boolean(data),
    canPrev,
    canNext,
    goPrev: () => setSkip((current) => Math.max(0, current - ADMIN_USUARIOS_PAGE_SIZE)),
    goNext: () => setSkip((current) => current + ADMIN_USUARIOS_PAGE_SIZE),
    goToSkip: setSkip,
    isLoading,
    isError,
    listError,
    editingUser,
    statusUser,
    statusDeactivating,
    statusError,
    updateError: updateMutation.error,
    isUpdating: updateMutation.isPending,
    isUpdatingStatus: statusMutation.isPending,
    openEdit,
    closeEdit,
    openStatus,
    closeStatus,
    handleEditSubmit,
    handleStatusConfirm,
  }
}
