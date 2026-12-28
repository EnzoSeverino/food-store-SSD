import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CartDrawer, useCartItemCount } from '@/features/cart'
import {
  homePathForRoles,
  isItemVisible,
  navGroupsForRoles,
  navItemForPath,
} from '@/shared/config/navigation'
import { useCartStore } from '@/shared/stores/cart-store'
import { LEGACY_UI_STORAGE_KEY, useUiStore } from '@/shared/stores/ui-store'
import type { Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

import { AppShell } from './AppShell'

interface RenderOptions {
  roles?: Role[]
  authenticated?: boolean
  path?: string
  onLogout?: () => void
}

function ConnectedShell({
  roles = [],
  authenticated = true,
  onLogout = vi.fn(),
}: Omit<RenderOptions, 'path'>) {
  const user = authenticated ? { id: 1, nombre: 'Ada', email: 'ada@foodstore.test', roles } : null
  const sidebarOpen = useUiStore((state) => state.sidebarOpen)
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
  const setSidebarOpen = useUiStore((state) => state.setSidebarOpen)
  const openCartDrawer = useUiStore((state) => state.openCartDrawer)
  const cartItemCount = useCartItemCount()
  const cartNavItem = navItemForPath('/carrito')
  const showCart =
    authenticated &&
    user !== null &&
    cartNavItem !== undefined &&
    isItemVisible(cartNavItem, user.roles)

  return (
    <AppShell
      groups={navGroupsForRoles(roles)}
      isAuthenticated={authenticated}
      user={user}
      homePath={user ? homePathForRoles(user.roles) : '/'}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={toggleSidebar}
      onCloseSidebar={() => setSidebarOpen(false)}
      showCart={showCart}
      cartItemCount={cartItemCount}
      onOpenCart={openCartDrawer}
      cartDrawer={showCart ? <CartDrawer /> : null}
      onLogout={onLogout}
    >
      <p>Contenido de la página</p>
    </AppShell>
  )
}

function renderShell({
  roles = [],
  authenticated = true,
  path = '/',
  onLogout = vi.fn(),
}: RenderOptions = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConnectedShell roles={roles} authenticated={authenticated} onLogout={onLogout} />
    </MemoryRouter>,
  )

  return { onLogout }
}

beforeEach(() => {
  resetStores()
})

describe('AppShell anonymous navigation', () => {
  it('shows only the anonymous options without identity, profile or logout', () => {
    renderShell({ authenticated: false })

    expect(screen.getByRole('link', { name: 'Catálogo' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Mi Perfil' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Menú' })).not.toBeInTheDocument()
    expect(document.querySelector('[data-shell-variant="topbar"]')).toBeInTheDocument()

    for (const label of [
      'Productos',
      'Categorías',
      'Ingredientes',
      'Stock',
      'Panel de Pedidos',
      'Usuarios',
      'Métricas',
      'Configuración',
    ]) {
      expect(screen.queryByRole('link', { name: label })).not.toBeInTheDocument()
    }
  })
})

describe('AppShell role navigation', () => {
  it.each<{ role: Role; variant: 'topbar' | 'sidebar'; labels: string[] }>([
    {
      role: 'CLIENT',
      variant: 'topbar',
      labels: ['Catálogo', 'Mi Carrito', 'Mis Pedidos', 'Mis Direcciones'],
    },
    {
      role: 'STOCK',
      variant: 'sidebar',
      labels: ['Productos', 'Categorías', 'Ingredientes', 'Stock'],
    },
    {
      role: 'PEDIDOS',
      variant: 'sidebar',
      labels: ['Panel de Pedidos'],
    },
    {
      role: 'ADMIN',
      variant: 'sidebar',
      labels: [
        'Catálogo',
        'Mi Carrito',
        'Mis Pedidos',
        'Mis Direcciones',
        'Productos',
        'Categorías',
        'Ingredientes',
        'Stock',
        'Panel de Pedidos',
        'Usuarios',
        'Métricas',
        'Configuración',
      ],
    },
  ])(
    'renders the $role menu in the $variant shell with a single Mi Perfil link',
    ({ role, variant, labels }) => {
      renderShell({ roles: [role] })

      expect(document.querySelector(`[data-shell-variant="${variant}"]`)).toBeInTheDocument()

      for (const label of labels) {
        expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
      }

      const profileLinks = screen.getAllByRole('link', { name: 'Mi Perfil' })
      expect(profileLinks).toHaveLength(1)
      expect(profileLinks[0]).toHaveAttribute('href', '/perfil')

      expect(screen.getByText('Ada')).toBeVisible()
      expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    },
  )

  it('uses the sidebar shell for mixed CLIENT + PEDIDOS roles', () => {
    renderShell({ roles: ['CLIENT', 'PEDIDOS'] })

    expect(document.querySelector('[data-shell-variant="sidebar"]')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Mi Perfil' })).toHaveLength(1)
  })

  it('marks Mi Perfil in UserMenu as current page when on /perfil', () => {
    renderShell({ roles: ['STOCK'], path: '/perfil' })

    expect(screen.getByRole('link', { name: 'Mi Perfil' })).toHaveAttribute('aria-current', 'page')
  })

  it('announces the active option as the current page', () => {
    renderShell({ roles: ['CLIENT'], path: '/carrito' })

    expect(screen.getByRole('link', { name: 'Mi Carrito' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Mis Pedidos' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Catálogo inactive on a nested private route', () => {
    renderShell({ roles: ['CLIENT'], path: '/carrito' })

    expect(screen.getByRole('link', { name: 'Catálogo' })).not.toHaveAttribute('aria-current')
  })

  it('calls onLogout from the session action', async () => {
    const { onLogout } = renderShell({ roles: ['CLIENT'] })

    await userEvent.setup().click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})

describe('AppShell cart control', () => {
  const burger = { id: 1, nombre: 'Hamburguesa', precio: 12.5 }

  it('shows the item count badge for a client and opens the cart drawer', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    renderShell({ roles: ['CLIENT'] })

    const cartButton = screen.getByRole('button', { name: 'Carrito 2' })
    expect(cartButton).toBeInTheDocument()

    await actor.click(cartButton)
    expect(screen.getByRole('dialog', { name: 'Carrito de compras' })).toBeInTheDocument()
    expect(screen.getByText('Hamburguesa')).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Cerrar carrito' }))
    expect(screen.queryByRole('dialog', { name: 'Carrito de compras' })).not.toBeInTheDocument()
  })

  it('updates the badge when the cart changes', () => {
    useCartStore.getState().addItem(burger, 1)
    renderShell({ roles: ['CLIENT'] })

    expect(screen.getByRole('button', { name: 'Carrito 1' })).toBeInTheDocument()

    act(() => {
      useCartStore.getState().addItem(burger, 3)
    })

    expect(screen.getByRole('button', { name: 'Carrito 4' })).toBeInTheDocument()
  })

  it('shows the cart button for ADMIN users', () => {
    renderShell({ roles: ['ADMIN'] })

    expect(screen.getByRole('button', { name: 'Carrito 0' })).toBeInTheDocument()
  })

  it.each<Role>(['STOCK', 'PEDIDOS'])('hides the cart control for %s users', (role) => {
    renderShell({ roles: [role] })

    expect(screen.queryByRole('button', { name: /Carrito/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Carrito de compras' })).not.toBeInTheDocument()
  })

  it('hides the cart control for anonymous users', () => {
    renderShell({ authenticated: false })

    expect(screen.queryByRole('button', { name: /Carrito/ })).not.toBeInTheDocument()
  })
})

describe('AppShell responsive menu', () => {
  it('starts collapsed and toggles aria-expanded', async () => {
    const actor = userEvent.setup()
    renderShell({ roles: ['STOCK'] })

    const toggle = screen.getByRole('button', { name: 'Menú' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await actor.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await actor.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes the menu after choosing an option', async () => {
    const actor = userEvent.setup()
    renderShell({ roles: ['CLIENT'] })

    const toggle = screen.getByRole('button', { name: 'Menú' })
    await actor.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await actor.click(screen.getByRole('link', { name: 'Mi Carrito' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('does not persist the open state in localStorage', async () => {
    const actor = userEvent.setup()
    renderShell({ roles: ['CLIENT'] })

    await actor.click(screen.getByRole('button', { name: 'Menú' }))

    const stored = localStorage.getItem(LEGACY_UI_STORAGE_KEY)

    expect(stored).toBeNull()
  })
})
