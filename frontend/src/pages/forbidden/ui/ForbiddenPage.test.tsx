import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { ForbiddenPage } from '@/pages/forbidden/ui/ForbiddenPage'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { resetStores } from '@/test/reset-stores'

function startSession(roles: Role[]) {
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
      { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
    )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/usuarios']}>
      <ForbiddenPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetStores()
})

describe('ForbiddenPage', () => {
  it('announces the denial and points a CLIENT user to the catalog', () => {
    startSession(['CLIENT'])
    renderPage()

    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
    expect(
      screen.getByText('No tenés los permisos necesarios para ver esta sección.'),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/')
  })

  it('points an ADMIN user to the metrics home', () => {
    startSession(['ADMIN'])
    renderPage()

    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute(
      'href',
      '/admin/metricas',
    )
  })

  it('points a multirole user to the home with the highest priority', () => {
    startSession(['CLIENT', 'PEDIDOS'])
    renderPage()

    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute(
      'href',
      '/gestion/pedidos',
    )
  })
})
