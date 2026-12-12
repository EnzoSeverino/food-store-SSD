import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { routes } from '@/app/router'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return router
}

describe('router', () => {
  it('documents the public and private route trees', () => {
    const publicPaths = routes[0].children?.map((route) => route.path)
    const privatePaths = routes[1].children?.map((route) => route.path)

    expect(publicPaths).toEqual(['/', '/login', '/register', '*'])
    expect(privatePaths).toEqual(['/perfil'])
  })

  it.each(['/', '/login', '/register'])('renders %s inside the public layout', async (path) => {
    renderAt(path)

    expect(await screen.findByRole('banner')).toBeInTheDocument()
  })

  it('renders the home page at /', async () => {
    renderAt('/')

    expect(await screen.findByRole('heading', { name: 'Food Store' })).toBeInTheDocument()
  })

  it('renders /perfil inside the private layout without the public banner', async () => {
    renderAt('/perfil')

    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('renders the 404 page inside the public layout for an unknown route', async () => {
    renderAt('/ruta-inexistente')

    expect(await screen.findByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })
})
