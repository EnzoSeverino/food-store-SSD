import { useMutation, useQueryClient } from '@tanstack/react-query'

import { login as loginRequest, me } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import type { LoginValues } from '../ui/LoginForm'

export function useLogin() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (values: LoginValues) => {
      const tokens = await loginRequest(values)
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
        // Never inherit server data from the anonymous session or another user.
        queryClient.clear()

        return user
      } catch (error) {
        store.logout()
        queryClient.clear()
        throw error
      }
    },
  })
}
