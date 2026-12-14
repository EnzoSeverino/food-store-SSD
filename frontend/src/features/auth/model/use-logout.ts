import { useMutation, useQueryClient } from '@tanstack/react-query'

import { logout as logoutRequest } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

export function useLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const store = useAuthStore.getState()
      const refreshToken = store.refreshToken

      try {
        if (refreshToken) {
          await logoutRequest({ refresh_token: refreshToken })
        }
      } finally {
        // The local session and cached server data are cleared even if the
        // request fails, so the next account never inherits them.
        store.logout()
        queryClient.clear()
      }
    },
  })
}
