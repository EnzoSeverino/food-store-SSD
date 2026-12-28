import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Badge } from './badge'

describe('Badge', () => {
  it('renders semantic variants cleanly', () => {
    const { rerender } = render(<Badge variant="success">Entregado</Badge>)
    expect(screen.getByText('Entregado')).toHaveClass('bg-success-50', 'text-success-800')

    rerender(<Badge variant="brand">Destacado</Badge>)
    expect(screen.getByText('Destacado')).toHaveClass('bg-brand-50', 'text-brand-700')
  })
})
