import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'

import { useLogout } from '@/features/auth'
import { CartDrawer, useCartItemCount } from '@/features/cart'
import {
  homePathForRoles,
  isItemVisible,
  navGroupsForRoles,
  navItemForPath,
  shellVariantForRoles,
} from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'
import { useUiStore } from '@/shared/stores/ui-store'
import { AppShell } from '@/widgets/app-shell'

import { RouteFallback } from './route-fallback'

export function AppShellLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const logout = useLogout()
  const [logoutPending, setLogoutPending] = useState(false)
  const user = useAuthStore((state) => state.user)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const sidebarOpen = useUiStore((state) => state.sidebarOpen)
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen)
  const openCartDrawer = useUiStore((state) => state.openCartDrawer)
  const cartItemCount = useCartItemCount()
  const groups = useMemo(() => navGroupsForRoles(user?.roles ?? []), [user?.roles])
  const variant = user ? shellVariantForRoles(user.roles) : 'topbar'
  const homePath = user ? homePathForRoles(user.roles) : '/'
  const cartNavItem = navItemForPath('/carrito')
  const showCart =
    isAuthenticated &&
    user !== null &&
    cartNavItem !== undefined &&
    isItemVisible(cartNavItem, user.roles)

  const handleCloseSidebar = useCallback(() => {
    setSidebarOpen(false)
  }, [setSidebarOpen])

  const handleLogout = useCallback(() => {
    setLogoutPending(true)
    navigate('/')
  }, [navigate])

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
      variant={variant}
      homePath={homePath}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={toggleSidebar}
      onCloseSidebar={handleCloseSidebar}
      showCart={showCart}
      cartItemCount={cartItemCount}
      onOpenCart={openCartDrawer}
      cartDrawer={showCart ? <CartDrawer /> : null}
      onLogout={handleLogout}
    >
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </AppShell>
  )
}
