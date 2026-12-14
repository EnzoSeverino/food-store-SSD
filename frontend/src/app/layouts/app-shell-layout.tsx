import { useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'

import { useLogout } from '@/features/auth'
import { navGroupsForRoles } from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'
import { AppShell } from '@/widgets/app-shell'

export function AppShellLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const logout = useLogout()
  const [logoutPending, setLogoutPending] = useState(false)
  const user = useAuthStore((state) => state.user)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const groups = useMemo(() => navGroupsForRoles(user?.roles ?? []), [user?.roles])

  const handleLogout = () => {
    setLogoutPending(true)
    navigate('/')
  }

  useEffect(() => {
    // The session is cleared only once the public location has committed.
    // Clearing it while a guarded route is still mounted would let RequireAuth
    // redirect to /login and the user would never reach /, even though the
    // design asks for / after a logout.
    if (!logoutPending || location.pathname !== '/') {
      return
    }

    setLogoutPending(false)
    logout.mutate()
  }, [logoutPending, location.pathname, logout])

  return (
    <AppShell
      groups={groups}
      isAuthenticated={isAuthenticated}
      user={user}
      onLogout={handleLogout}
    >
      <Outlet />
    </AppShell>
  )
}
