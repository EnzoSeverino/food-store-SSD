import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getAdminUsers,
  me,
  setAdminUserStatus,
  updateAdminUser,
  type AdminUser,
  type AdminUserListParams,
  type AdminUserListResponse,
  type UpdateAdminUserPayload,
} from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

export const ADMIN_USERS_QUERY_KEY = ['admin', 'usuarios'] as const

export function adminUsersQueryKey(params: AdminUserListParams = {}) {
  return [...ADMIN_USERS_QUERY_KEY, 'list', params] as const
}

export function useAdminUsers(params: AdminUserListParams = {}) {
  return useQuery<AdminUserListResponse>({
    queryKey: adminUsersQueryKey(params),
    queryFn: () => getAdminUsers(params),
    placeholderData: keepPreviousData,
  })
}

type QueryClientLike = ReturnType<typeof useQueryClient>

async function afterUserMutation(queryClient: QueryClientLike, updated: AdminUser) {
  const currentUser = useAuthStore.getState().user

  if (currentUser?.id === updated.id) {
    try {
      const fresh = await me()
      useAuthStore.getState().setUser(fresh)
    } catch {
      // Session refresh is best-effort: the mutation already succeeded server-side.
    }
  }

  await queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY })
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateAdminUserPayload }) =>
      updateAdminUser(id, payload),
    onSuccess: (updated) => afterUserMutation(queryClient, updated),
  })
}

export function useSetAdminUserStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, activo }: { id: number; activo: boolean }) =>
      setAdminUserStatus(id, activo),
    onSuccess: (updated) => afterUserMutation(queryClient, updated),
  })
}
