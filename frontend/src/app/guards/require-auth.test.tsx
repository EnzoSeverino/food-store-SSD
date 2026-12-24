import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { RequireAuth } from '@/app/guards/require-auth'
import { useAuthStore, type AuthUser } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

const user: AuthUser = {
  id: 7,
  nombre: 'Ada',
  email: 'ada@foodstore.test',
  roles: ['CLIENT'],
}

function LoginProbe() {
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? 'none'

  return (
    <div>
      <h1>Iniciar sesión</h1>
      <p>from:{from}</p>
    </div>
  )
}

function PrivatePage() {
  return <h1>Contenido privado</h1>
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route element={<RequireAuth />}>
          <Route path="/perfil" element={<PrivatePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

function signIn() {
  act(() => {
    useAuthStore.getState().login({ accessToken: 'access-1' }, user)
  })
}

beforeEach(() => {
  resetStores()
})

describe('RequireAuth', () => {
  it('redirects to /login with the requested destination and hides the private content', () => {
    renderAt('/perfil')

    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByText('from:/perfil')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Contenido privado' })).not.toBeInTheDocument()
  })

  it('keeps the query string as part of the destination', () => {
    renderAt('/perfil?tab=datos')

    expect(screen.getByText('from:/perfil?tab=datos')).toBeInTheDocument()
  })

  it('renders the private content with a session', () => {
    signIn()
    renderAt('/perfil')

    expect(screen.getByRole('heading', { name: 'Contenido privado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
  })

  it('shows a loading message while session hydration is in progress', () => {
    useAuthStore.getState().setHydrating(true)
    renderAt('/perfil')

    expect(screen.getByRole('status')).toHaveTextContent('Verificando sesión...')
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Contenido privado' })).not.toBeInTheDocument()
  })

  it('redirects to /login when the session is closed on a private route', () => {
    signIn()
    renderAt('/perfil')

    expect(screen.getByRole('heading', { name: 'Contenido privado' })).toBeInTheDocument()

    act(() => {
      useAuthStore.getState().logout()
    })

    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByText('from:/perfil')).toBeInTheDocument()
  })
})
