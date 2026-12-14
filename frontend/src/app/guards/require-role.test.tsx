import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { RequireRole } from '@/app/guards/require-role'
import { useAuthStore, type AuthUser, type Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

function UrlProbe() {
  const location = useLocation()

  return <p>url:{location.pathname}</p>
}

function AdminPage() {
  return <h1>Usuarios</h1>
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <UrlProbe />
      <Routes>
        <Route element={<RequireRole roles={['ADMIN']} />}>
          <Route path="/admin/usuarios" element={<AdminPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

function signInWith(roles: Role[]) {
  act(() => {
    useAuthStore
      .getState()
      .login({ accessToken: 'access-1', refreshToken: 'refresh-1' }, { ...user, roles })
  })
}

function updateRoles(roles: Role[]) {
  act(() => {
    const current = useAuthStore.getState().user

    if (current) {
      useAuthStore.setState({ user: { ...current, roles } })
    }
  })
}

beforeEach(() => {
  resetStores()
})

describe('RequireRole', () => {
  it('renders the 403 in place and preserves the requested URL', () => {
    signInWith(['CLIENT'])
    renderAt('/admin/usuarios')

    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Usuarios' })).not.toBeInTheDocument()
    expect(screen.getByText('url:/admin/usuarios')).toBeInTheDocument()
  })

  it('renders the protected content for an allowed role', () => {
    signInWith(['ADMIN'])
    renderAt('/admin/usuarios')

    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('replaces the content with the 403 when the role is revoked', () => {
    signInWith(['ADMIN'])
    renderAt('/admin/usuarios')

    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()

    updateRoles(['CLIENT'])

    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(screen.getByText('url:/admin/usuarios')).toBeInTheDocument()
  })

  it('renders the content when the role is granted', () => {
    signInWith(['CLIENT'])
    renderAt('/admin/usuarios')

    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()

    updateRoles(['CLIENT', 'ADMIN'])

    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
  })
})
