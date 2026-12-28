import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Alert } from './alert'

describe('Alert', () => {
  it('uses role="status" for info and success', () => {
    const { rerender } = render(<Alert variant="info">Dato informativo</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Dato informativo')

    rerender(<Alert variant="success">Guardado</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Guardado')
  })

  it('uses role="alert" for error and warning', () => {
    const { rerender } = render(
      <Alert variant="error" title="Error">
        Algo falló
      </Alert>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Algo falló')
    expect(screen.getByText('Error')).toBeInTheDocument()

    rerender(<Alert variant="warning">Revisá los datos</Alert>)
    expect(screen.getByRole('alert')).toHaveTextContent('Revisá los datos')
  })
})
