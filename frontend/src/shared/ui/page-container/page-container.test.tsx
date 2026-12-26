import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PageContainer } from './page-container'

describe('PageContainer', () => {
  it('applies the selected max-width variant', () => {
    render(
      <PageContainer as="main" size="xl">
        Página
      </PageContainer>,
    )

    expect(screen.getByRole('main')).toHaveClass('max-w-7xl', 'mx-auto')
  })
})
