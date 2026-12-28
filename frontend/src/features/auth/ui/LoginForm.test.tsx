import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'

import { LoginForm } from './LoginForm'
import { ACCOUNT_DISABLED_MESSAGE, INVALID_CREDENTIALS_MESSAGE } from '../model/errors'

function apiError(
  status: number,
  overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {},
) {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
    ...overrides,
  })
}

describe('LoginForm', () => {
  it('does not submit when the fields are empty', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<LoginForm onSubmit={onSubmit} />)

    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    expect(await screen.findByText('El email es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('La contraseña es obligatoria.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects passwords shorter than eight characters', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<LoginForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'short')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    expect(
      await screen.findByText('La contraseña debe tener al menos 8 caracteres.'),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits valid credentials', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<LoginForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'Secret123')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'Secret123' }),
    )
  })

  it('maps server field errors without the location prefix', () => {
    render(
      <LoginForm
        onSubmit={vi.fn()}
        error={apiError(400, {
          errors: [{ field: 'body.email', message: 'El email no es válido.' }],
        })}
      />,
    )

    expect(screen.getByText('El email no es válido.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows a single credentials message and does not reveal the field on 401', () => {
    render(<LoginForm onSubmit={vi.fn()} error={apiError(401)} />)

    expect(screen.getByRole('alert')).toHaveTextContent(INVALID_CREDENTIALS_MESSAGE)
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Contraseña')).not.toHaveAttribute('aria-invalid')
  })

  it('shows the deactivated-account message on 403 instead of invalid credentials', () => {
    render(<LoginForm onSubmit={vi.fn()} error={apiError(403)} />)

    expect(screen.getByRole('alert')).toHaveTextContent(ACCOUNT_DISABLED_MESSAGE)
    expect(screen.getByRole('alert')).not.toHaveTextContent(INVALID_CREDENTIALS_MESSAGE)
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Contraseña')).not.toHaveAttribute('aria-invalid')
  })

  it('shows the wait message on 429', () => {
    render(<LoginForm onSubmit={vi.fn()} error={apiError(429)} />)

    expect(screen.getByRole('alert')).toHaveTextContent(/Demasiados intentos/)
  })

  it('toggles password visibility with accessible button labels', async () => {
    const user = userEvent.setup()
    render(<LoginForm onSubmit={vi.fn()} />)

    const passwordInput = screen.getByLabelText('Contraseña')
    expect(passwordInput).toHaveAttribute('type', 'password')

    const showButton = screen.getByRole('button', { name: 'Mostrar contraseña' })
    expect(showButton).toHaveAttribute('aria-pressed', 'false')

    await user.click(showButton)
    expect(passwordInput).toHaveAttribute('type', 'text')
    const hideButton = screen.getByRole('button', { name: 'Ocultar contraseña' })
    expect(hideButton).toHaveAttribute('aria-pressed', 'true')

    await user.click(hideButton)
    expect(passwordInput).toHaveAttribute('type', 'password')
  })
})
