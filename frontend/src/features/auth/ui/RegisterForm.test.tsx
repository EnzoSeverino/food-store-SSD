import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'

import { RegisterForm } from './RegisterForm'
import { EMAIL_TAKEN_MESSAGE } from '../model/errors'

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

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre'), 'Ada')
  await user.type(screen.getByLabelText('Apellido'), 'Lovelace')
  await user.type(screen.getByLabelText('Email'), 'ada@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'Secret123')
}

describe('RegisterForm', () => {
  it('rejects a name shorter than two characters', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<RegisterForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Nombre'), 'A')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByText('El nombre debe tener al menos 2 caracteres.'),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects passwords shorter than eight characters', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<RegisterForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Nombre'), 'Ada')
    await user.type(screen.getByLabelText('Apellido'), 'Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'short')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByText('La contraseña debe tener al menos 8 caracteres.'),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects passwords exceeding 72 UTF-8 bytes including multibyte characters', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<RegisterForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Nombre'), 'Ada')
    await user.type(screen.getByLabelText('Apellido'), 'Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    // 37 'ñ' characters = 74 UTF-8 bytes (> 72 byte bcrypt limit)
    await user.type(screen.getByLabelText('Contraseña'), 'ñ'.repeat(37))
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByText('La contraseña no puede superar los 72 bytes.'),
    ).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits the registration payload', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<RegisterForm onSubmit={onSubmit} />)

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        nombre: 'Ada',
        apellido: 'Lovelace',
        email: 'ada@example.com',
        password: 'Secret123',
      }),
    )
  })

  it('maps server field errors to the matching input', () => {
    render(
      <RegisterForm
        onSubmit={vi.fn()}
        error={apiError(400, {
          errors: [{ field: 'body.password', message: 'La contraseña es insegura.' }],
        })}
      />,
    )

    expect(screen.getByText('La contraseña es insegura.')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the conflict message on 409', () => {
    render(<RegisterForm onSubmit={vi.fn()} error={apiError(409)} />)

    expect(screen.getByRole('alert')).toHaveTextContent(EMAIL_TAKEN_MESSAGE)
  })

  it('shows the wait message on 429', () => {
    render(<RegisterForm onSubmit={vi.fn()} error={apiError(429)} />)

    expect(screen.getByRole('alert')).toHaveTextContent(/Demasiados intentos/)
  })

  it('toggles password visibility with accessible button labels', async () => {
    const user = userEvent.setup()
    render(<RegisterForm onSubmit={vi.fn()} />)

    const passwordInput = screen.getByLabelText('Contraseña')
    expect(passwordInput).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(passwordInput).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(passwordInput).toHaveAttribute('type', 'password')
  })
})
