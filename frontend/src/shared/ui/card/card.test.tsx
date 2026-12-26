import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Card } from './card'

describe('Card', () => {
  it('renders semantic element and padding classes', () => {
    render(
      <Card as="article" padding="lg">
        Contenido
      </Card>,
    )

    const article = screen.getByRole('article')
    expect(article).toHaveClass('bg-surface', 'border-border', 'p-6')
    expect(article).toHaveTextContent('Contenido')
  })
})
