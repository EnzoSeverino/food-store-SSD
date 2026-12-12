import { useMutation } from '@tanstack/react-query'

import { me, register as registerRequest } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import type { RegisterValues } from '../ui/RegisterForm'

export function useRegister() {
  return useMutation({
    mutationFn: async (values: RegisterValues) => {
      const tokens = await registerRequest(values)
      const store = useAuthStore.getState()

      store.updateTokens({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
      })

      try {
        const user = await me()

        store.login(
          { accessToken: tokens.access_token, refreshToken: tokens.refresh_token },
          user,
        )

        return user
      } catch (error) {
        store.logout()
        throw error
      }
    },
  })
}
