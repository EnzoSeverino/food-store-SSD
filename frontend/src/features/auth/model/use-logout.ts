import { useMutation, useQueryClient } from '@tanstack/react-query'

import { logout as logoutRequest } from '@/shared/api'
import { clearSessionState } from '@/shared/lib/session-cleanup'
import { useAuthStore } from '@/shared/stores/auth-store'

export function useLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { accessToken } = useAuthStore.getState()

      try {
        if (accessToken) {
          await logoutRequest()
        }
      } finally {
        // The local session, cached server data, checkout confirmation and
        // drawers are cleared even if the request fails.
        clearSessionState({ queryClient })
      }
    },
  })
}
