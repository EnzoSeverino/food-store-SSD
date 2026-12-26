import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuthStore } from '@/shared/stores/auth-store'

export function RequireAuth() {
  const isHydrating = useAuthStore((state) => state.isHydrating)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const location = useLocation()

  if (isHydrating) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10">
        <p role="status" className="text-sm text-ink-muted">
          Verificando sesión...
        </p>
      </section>
    )
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }

  return <Outlet />
}
