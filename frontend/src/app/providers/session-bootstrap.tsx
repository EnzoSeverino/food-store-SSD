import { useEffect } from 'react'

import { me, refresh } from '@/shared/api'
import {
  purgeLegacyAuthStorage,
  toAuthUser,
  useAuthStore,
} from '@/shared/stores/auth-store'

let inflightHydration: Promise<void> | null = null

export function resetSessionBootstrapForTests(): void {
  inflightHydration = null
}

function runHydration(): Promise<void> {
  if (inflightHydration) {
    return inflightHydration
  }

  const promise = (async () => {
    purgeLegacyAuthStorage()

    const store = useAuthStore.getState()
    const startGen = store.sessionGeneration
    const initialToken = store.accessToken

    if (initialToken) {
      try {
        const user = await me({ skipErrorToast: true })
        const current = useAuthStore.getState()

        if (current.sessionGeneration === startGen && current.accessToken !== null) {
          current.setUser(toAuthUser(user))
        }
      } catch {
        // Network failures keep the in-memory session; 401s are handled by the
        // session refresh coordinator.
      } finally {
        const current = useAuthStore.getState()
        if (current.sessionGeneration === startGen) {
          current.setHydrating(false)
        }
      }
      return
    }

    store.setHydrating(true)
    try {
      const tokens = await refresh({ skipErrorToast: true })
      const afterRefresh = useAuthStore.getState()

      if (afterRefresh.sessionGeneration !== startGen) {
        return
      }

      afterRefresh.updateTokens({ accessToken: tokens.access_token })

      const user = await me({ skipAuthRefresh: true, skipErrorToast: true })
      const afterMe = useAuthStore.getState()

      if (afterMe.sessionGeneration !== startGen) {
        return
      }

      afterMe.hydrateSession({ accessToken: tokens.access_token }, toAuthUser(user))
    } catch {
      const current = useAuthStore.getState()
      // Never leave a dangling temporary accessToken without a hydrated user.
      if (current.sessionGeneration === startGen && current.user === null) {
        useAuthStore.setState({ accessToken: null })
      }
    } finally {
      const current = useAuthStore.getState()
      if (current.sessionGeneration === startGen) {
        current.setHydrating(false)
      }
    }
  })().finally(() => {
    if (inflightHydration === promise) {
      inflightHydration = null
    }
  })

  inflightHydration = promise
  return promise
}

/**
 * Rehydrates the in-memory session once on app load via the HttpOnly refresh
 * cookie (`POST /auth/refresh` -> `GET /auth/me`), or refreshes the current
 * user if an access token is already present. Deduplicated at module level so
 * React `<StrictMode>` never triggers a double refresh rotation.
 */
export function SessionBootstrap() {
  useEffect(() => {
    void runHydration()
  }, [])

  return null
}
