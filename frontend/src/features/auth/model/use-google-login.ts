import { useMutation, useQueryClient } from '@tanstack/react-query'

import { loginWithGoogle, me } from '@/shared/api'
import { clearSessionState } from '@/shared/lib/session-cleanup'
import { toAuthUser, useAuthStore } from '@/shared/stores/auth-store'

export function useGoogleLogin() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (credential: string) => {
      const tokens = await loginWithGoogle({ credential })
      const store = useAuthStore.getState()

      store.updateTokens({ accessToken: tokens.access_token })

      try {
        const user = await me({ skipErrorToast: true })

        store.login({ accessToken: tokens.access_token }, toAuthUser(user))
        // Never inherit server data, cart, confirmation storage or open drawers
        // from the anonymous session or another user.
        clearSessionState({ queryClient, preserveAuth: true })

        return user
      } catch (error) {
        clearSessionState({ queryClient })
        throw error
      }
    },
  })
}
