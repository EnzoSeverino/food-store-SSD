import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { BackLink } from './back-link'

describe('BackLink', () => {
  it('renders a link with the given label and destination', () => {
    render(
      <MemoryRouter>
        <BackLink to="/pedidos">Volver a mis pedidos</BackLink>
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Volver a mis pedidos' })
    expect(link).toHaveAttribute('href', '/pedidos')
  })
})
