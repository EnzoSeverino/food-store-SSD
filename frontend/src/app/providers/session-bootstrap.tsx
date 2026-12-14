import { useEffect, useRef } from 'react'

import { me } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

/**
 * Refreshes the persisted user (name and roles) once per app load. It never
 * blocks the render and never logs out on its own: a network failure keeps the
 * session, and a 401 is handled by the refresh coordinator installed at
 * bootstrap.
 */
export function SessionBootstrap() {
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) {
      return
    }

    ran.current = true

    const { accessToken } = useAuthStore.getState()

    if (!accessToken) {
      return
    }

    let active = true

    me()
      .then((user) => {
        if (active) {
          useAuthStore.getState().setUser({
            id: user.id,
            nombre: user.nombre,
            email: user.email,
            roles: user.roles,
          })
        }
      })
      .catch(() => {
        // Network failures keep the persisted session; 401s are handled by the
        // session refresh coordinator.
      })

    return () => {
      active = false
    }
  }, [])

  return null
}
