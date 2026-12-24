import { useMutation, useQueryClient } from '@tanstack/react-query'

import { me, register as registerRequest } from '@/shared/api'
import { clearSessionState } from '@/shared/lib/session-cleanup'
import { toAuthUser, useAuthStore } from '@/shared/stores/auth-store'

import type { RegisterValues } from '../ui/RegisterForm'

export function useRegister() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (values: RegisterValues) => {
      const tokens = await registerRequest(values)
      const store = useAuthStore.getState()

      store.updateTokens({ accessToken: tokens.access_token })

      try {
        const user = await me({ skipErrorToast: true })

        store.login({ accessToken: tokens.access_token }, toAuthUser(user))
        // Never inherit server data, confirmation storage or open drawers from
        // the anonymous session or another user.
        clearSessionState({ queryClient, preserveAuth: true })

        return user
      } catch (error) {
        clearSessionState({ queryClient })
        throw error
      }
    },
  })
}
