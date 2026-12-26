import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { Textarea } from './textarea'

describe('Textarea', () => {
  it('binds label and accepts input', async () => {
    const user = userEvent.setup()
    render(<Textarea label="Notas" placeholder="Sin sal" />)

    const field = screen.getByLabelText('Notas')
    await user.type(field, 'Tocar timbre')
    expect(field).toHaveValue('Tocar timbre')
  })

  it('announces error with role=alert and aria-invalid', () => {
    render(<Textarea label="Motivo" error="El motivo es obligatorio" />)

    const field = screen.getByLabelText('Motivo')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription(/El motivo es obligatorio/)
    expect(screen.getByRole('alert')).toHaveTextContent('El motivo es obligatorio')
  })
})
