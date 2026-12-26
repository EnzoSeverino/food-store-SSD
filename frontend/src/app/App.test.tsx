import { render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { AppProviders } from '@/app/providers/app-providers'
import { createQueryClient } from '@/app/providers/query-client'
import { routes } from '@/app/router'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getCategories: vi.fn().mockResolvedValue([]),
    getCatalogAllergens: vi.fn().mockResolvedValue([]),
    getPublicConfiguracion: vi.fn().mockResolvedValue({
      costo_envio: 0,
      horario_atencion: '',
      mensaje_sistema: '',
      zona_entrega: '',
    }),
    getIngredients: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 }),
    getProducts: vi.fn().mockResolvedValue({ items: [], total: 0, skip: 0, limit: 12 }),
  }
})

describe('App', () => {
  it('renders the public home page at / without console errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })

    render(<AppProviders router={router} queryClient={createQueryClient()} />)

    expect(
      await screen.findByRole('heading', { name: 'Encontrá tu próxima comida' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(consoleError).not.toHaveBeenCalled()
  })
})
