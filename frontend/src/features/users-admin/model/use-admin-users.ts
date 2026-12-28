import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getAdminUsers,
  me,
  queryKeys,
  setAdminUserStatus,
  updateAdminUser,
  type AdminUser,
  type AdminUserListParams,
  type AdminUserListResponse,
  type UpdateAdminUserPayload,
} from '@/shared/api'
import { toAuthUser, useAuthStore } from '@/shared/stores/auth-store'

export const ADMIN_USERS_QUERY_KEY = queryKeys.admin.usuarios.all

export function adminUsersQueryKey(params: AdminUserListParams = {}) {
  return queryKeys.admin.usuarios.list(params)
}

export function useAdminUsers(params: AdminUserListParams = {}) {
  return useQuery<AdminUserListResponse>({
    queryKey: adminUsersQueryKey(params),
    queryFn: ({ signal }) => getAdminUsers(params, { signal }),
    placeholderData: keepPreviousData,
  })
}

type QueryClientLike = ReturnType<typeof useQueryClient>

async function afterUserMutation(queryClient: QueryClientLike, updated: AdminUser) {
  const currentUser = useAuthStore.getState().user
  const invalidations: Array<Promise<unknown>> = [
    queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY }),
  ]

  if (currentUser?.id === updated.id) {
    invalidations.push(queryClient.invalidateQueries({ queryKey: queryKeys.profile.me }))
    try {
      const fresh = await me()
      useAuthStore.getState().setUser(toAuthUser(fresh))
    } catch {
      // Session refresh is best-effort: the mutation already succeeded server-side.
    }
  }

  await Promise.all(invalidations)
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
    mutationFn: ({ id, activo }: { id: number; activo: boolean }) => setAdminUserStatus(id, activo),
    onSuccess: (updated) => afterUserMutation(queryClient, updated),
  })
}
