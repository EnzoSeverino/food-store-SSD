import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { NotFoundPage } from '@/pages/not-found/ui/NotFoundPage'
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
    <MemoryRouter initialEntries={['/ruta-inexistente']}>
      <NotFoundPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetStores()
})

describe('NotFoundPage', () => {
  it('announces the 404 and points an anonymous visitor to the catalog', () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument()
    expect(screen.getByText('La ruta que buscás no existe o cambió de lugar.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/')
  })

  it.each<{ roles: Role[]; href: string }>([
    { roles: ['CLIENT'], href: '/' },
    { roles: ['STOCK'], href: '/gestion/productos' },
    { roles: ['PEDIDOS'], href: '/gestion/pedidos' },
    { roles: ['ADMIN'], href: '/admin/metricas' },
    { roles: ['CLIENT', 'PEDIDOS'], href: '/gestion/pedidos' },
  ])('points $roles users to $href', ({ roles, href }) => {
    startSession(roles)
    renderPage()

    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', href)
  })
})
