import { useMutation } from '@tanstack/react-query'

import { logout as logoutRequest } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

export function useLogout() {
  return useMutation({
    mutationFn: async () => {
      const store = useAuthStore.getState()
      const refreshToken = store.refreshToken

      try {
        if (refreshToken) {
          await logoutRequest({ refresh_token: refreshToken })
        }
      } finally {
        // The local session is cleared even if the request fails.
        store.logout()
      }
    },
  })
}
