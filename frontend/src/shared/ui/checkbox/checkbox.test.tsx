import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { Checkbox } from './checkbox'

describe('Checkbox', () => {
  it('toggles via label click and keyboard', async () => {
    const user = userEvent.setup()
    render(<Checkbox label="Incluir eliminados" description="Muestra registros dados de baja" />)

    const checkbox = screen.getByLabelText('Incluir eliminados')
    expect(checkbox).not.toBeChecked()
    expect(checkbox).toHaveAccessibleDescription(/Muestra registros dados de baja/)

    await user.click(checkbox)
    expect(checkbox).toBeChecked()
  })

  it('announces error with role=alert and aria-invalid', () => {
    render(<Checkbox label="Aceptar términos" error="Debés aceptar los términos" />)

    const checkbox = screen.getByLabelText('Aceptar términos')
    expect(checkbox).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Debés aceptar los términos')
  })
})
