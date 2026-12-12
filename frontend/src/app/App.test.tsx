import { render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { AppProviders } from '@/app/providers/app-providers'
import { createQueryClient } from '@/app/providers/query-client'
import { routes } from '@/app/router'

describe('App', () => {
  it('renders the public home page at / without console errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })

    render(<AppProviders router={router} queryClient={createQueryClient()} />)

    expect(await screen.findByRole('heading', { name: 'Food Store' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(consoleError).not.toHaveBeenCalled()
  })
})
