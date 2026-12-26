import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, UNSAFE_createMemoryHistory, UNSAFE_createRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { postAuthPath, safeRedirectPath } from '@/app/navigation'
import { routes } from '@/app/router'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

async function createRouterAt(initialPath: string) {
  const history = UNSAFE_createMemoryHistory({ initialEntries: [initialPath] })
  const router = UNSAFE_createRouter({ routes, history })

  await act(async () => {
    await router.initialize()
  })

  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByRole('banner')

  return { history, router }
}

function signInWith(roles: Role[]) {
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
      { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
    )
}

beforeEach(() => {
  resetStores()
})

describe('safeRedirectPath', () => {
  it('accepts an internal path', () => {
    expect(safeRedirectPath('/carrito')).toBe('/carrito')
    expect(safeRedirectPath('/perfil?tab=datos')).toBe('/perfil?tab=datos')
  })

  it('discards values that are not internal paths', () => {
    expect(safeRedirectPath(undefined)).toBeNull()
    expect(safeRedirectPath(null)).toBeNull()
    expect(safeRedirectPath(42)).toBeNull()
    expect(safeRedirectPath('https://example.com')).toBeNull()
    expect(safeRedirectPath('carrito')).toBeNull()
    expect(safeRedirectPath('//externo')).toBeNull()
    expect(safeRedirectPath('/\\evil.com')).toBeNull()
    expect(safeRedirectPath('/carrito\n')).toBeNull()
  })

  it('discards the session entry points to avoid a login loop', () => {
    expect(safeRedirectPath('/login')).toBeNull()
    expect(safeRedirectPath('/login/')).toBeNull()
    expect(safeRedirectPath('/register')).toBeNull()
    expect(safeRedirectPath('/register/')).toBeNull()
    expect(safeRedirectPath('/login?from=/perfil')).toBeNull()
  })
})

describe('postAuthPath', () => {
  it('prefers a valid saved destination', () => {
    expect(postAuthPath('/carrito', ['CLIENT'])).toBe('/carrito')
  })

  it('falls back to the role home when the role cannot access the saved destination', () => {
    expect(postAuthPath('/admin/usuarios', ['CLIENT'])).toBe('/')
    expect(postAuthPath('/gestion/productos', ['PEDIDOS'])).toBe('/gestion/pedidos')
    expect(postAuthPath('/admin/metricas', ['STOCK'])).toBe('/gestion/productos')
    expect(postAuthPath('/admin/usuarios', ['ADMIN'])).toBe('/admin/usuarios')
  })

  it('falls back to the role home for an invalid destination', () => {
    expect(postAuthPath('//externo', ['CLIENT'])).toBe('/')
    expect(postAuthPath('/login', ['ADMIN'])).toBe('/admin/metricas')
  })

  it('uses the role home without a destination', () => {
    expect(postAuthPath(undefined, ['CLIENT'])).toBe('/')
    expect(postAuthPath(undefined, ['PEDIDOS'])).toBe('/gestion/pedidos')
    expect(postAuthPath(undefined, ['STOCK'])).toBe('/gestion/productos')
    expect(postAuthPath(undefined, ['ADMIN'])).toBe('/admin/metricas')
  })
})

describe('client-side navigation', () => {
  it('navigates on internal links, advances the history index and goes back', async () => {
    const user = userEvent.setup()
    const { history, router } = await createRouterAt('/')

    expect(router.state.location.pathname).toBe('/')
    expect(history.index).toBe(0)

    await user.click(screen.getByRole('link', { name: 'Crear cuenta' }))

    expect(router.state.location.pathname).toBe('/register')
    expect(history.index).toBe(1)

    await act(async () => {
      await router.navigate(-1)
    })

    expect(router.state.location.pathname).toBe('/')
    expect(history.index).toBe(0)
  })

  it('renders the 404 page inside the shell for an unknown route', async () => {
    await createRouterAt('/ruta-inexistente')

    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('navigates from the role menu without remounting the shell', async () => {
    const user = userEvent.setup()
    signInWith(['CLIENT'])
    const { router } = await createRouterAt('/')
    const banner = screen.getByRole('banner')

    await user.click(screen.getByRole('link', { name: 'Mi Carrito' }))

    expect(router.state.location.pathname).toBe('/carrito')
    expect(await screen.findByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBe(banner)
  })
})
