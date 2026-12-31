import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProductThumbnail } from './product-thumbnail'

describe('ProductThumbnail', () => {
  it('renders the product image when src is provided', () => {
    render(<ProductThumbnail src="https://example.com/pizza.jpg" name="Pizza" />)

    const img = screen.getByRole('img', { name: 'Pizza' })
    expect(img).toHaveAttribute('src', 'https://example.com/pizza.jpg')
  })

  it('renders fallback icon when src is empty', () => {
    render(<ProductThumbnail src="   " name="Pizza" />)

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('falls back on image error and retries when src changes', () => {
    const { rerender } = render(
      <ProductThumbnail src="https://example.com/broken.jpg" name="Pizza" />,
    )

    fireEvent.error(screen.getByRole('img', { name: 'Pizza' }))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()

    rerender(<ProductThumbnail src="https://example.com/fixed.jpg" name="Pizza" />)
    expect(screen.getByRole('img', { name: 'Pizza' })).toHaveAttribute(
      'src',
      'https://example.com/fixed.jpg',
    )
  })
})
