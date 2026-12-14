import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PlaceholderPage } from '@/pages/placeholder/ui/PlaceholderPage'

describe('PlaceholderPage', () => {
  it('renders the title as a heading and announces the future feature', () => {
    render(
      <PlaceholderPage
        title="Mi Carrito"
        description="La sección Mi Carrito llega con la feature de carrito."
      />,
    )

    expect(screen.getByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(
      screen.getByText('La sección Mi Carrito llega con la feature de carrito.'),
    ).toBeVisible()
  })
})
