import { Suspense } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { postAuthPath } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'

import { RouteFallback } from './route-fallback'

export function AuthRouteLayout() {
  const isHydrating = useAuthStore((state) => state.isHydrating)
  const user = useAuthStore((state) => state.user)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const location = useLocation()

  if (!isHydrating && isAuthenticated && user) {
    const from = (location.state as { from?: unknown } | null)?.from
    return <Navigate to={postAuthPath(from, user.roles)} replace />
  }

  return (
    <main className="flex min-h-screen flex-col bg-canvas text-ink">
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </main>
  )
}
