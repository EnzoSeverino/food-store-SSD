import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Input } from '@/shared/ui/input'

describe('Input', () => {
  it('keeps the label bound to the control', () => {
    render(<Input label="Email" defaultValue="ada@foodstore.test" />)

    expect(screen.getByLabelText('Email')).toHaveValue('ada@foodstore.test')
  })

  it('marks aria-invalid and describes the field with its error', () => {
    render(<Input label="Email" error="Formato inválido" hint="Usá tu correo corporativo" />)
    const input = screen.getByLabelText('Email')

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(/Formato inválido/)
    expect(screen.getByRole('alert')).toHaveTextContent('Formato inválido')
    expect(screen.getByText('Usá tu correo corporativo')).toBeInTheDocument()
  })

  it('does not set aria-invalid nor aria-describedby for a valid empty field', () => {
    render(<Input label="Email" />)
    const input = screen.getByLabelText('Email')

    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
  })

  it('accepts typed text', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Input label="Email" onChange={onChange} />)

    await user.type(screen.getByLabelText('Email'), 'ada')

    expect(onChange).toHaveBeenCalled()
    expect(screen.getByLabelText('Email')).toHaveValue('ada')
  })

  it('forwards the ref so TanStack Form can bind it', () => {
    const ref = createRef<HTMLInputElement>()
    render(<Input ref={ref} label="Email" />)

    expect(ref.current).toBeInstanceOf(HTMLInputElement)
  })

  it('renders an endAdornment without breaking label association', () => {
    render(
      <Input
        label="Contraseña"
        type="password"
        endAdornment={<button type="button">Mostrar</button>}
      />,
    )

    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Mostrar' })).toBeInTheDocument()
  })
})
