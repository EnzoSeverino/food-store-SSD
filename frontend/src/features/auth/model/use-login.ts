import { useMutation } from '@tanstack/react-query'

import { login as loginRequest, me } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import type { LoginValues } from '../ui/LoginForm'

export function useLogin() {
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

        return user
      } catch (error) {
        store.logout()
        throw error
      }
    },
  })
}
