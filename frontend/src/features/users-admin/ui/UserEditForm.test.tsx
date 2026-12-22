import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'

import { DUPLICATE_EMAIL_MESSAGE } from '../model/errors'
import { UserEditForm, type UserEditFormValues } from './UserEditForm'

const initialValues: UserEditFormValues = {
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT'],
}

function apiError(status: number, overrides: Partial<ConstructorParameters<typeof ApiError>[0]> = {}) {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
    ...overrides,
  })
}

describe('UserEditForm', () => {
  it('validates required fields and at least one role before submitting', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <UserEditForm
        initialValues={{ nombre: '', apellido: '', email: '', roles: [] }}
        onSubmit={onSubmit}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('El nombre es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('El apellido es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('El email es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('Seleccioná al menos un rol.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('validates email format and name length', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <UserEditForm
        initialValues={{
          nombre: 'A',
          apellido: 'Lovelace',
          email: 'not-an-email',
          roles: ['CLIENT'],
        }}
        onSubmit={onSubmit}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('El nombre debe tener al menos 2 caracteres.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Ingresá un email válido.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits the edited values and selected roles', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<UserEditForm initialValues={initialValues} onSubmit={onSubmit} />)

    await user.clear(screen.getByLabelText('Nombre'))
    await user.type(screen.getByLabelText('Nombre'), 'Grace')
    await user.clear(screen.getByLabelText('Email'))
    await user.type(screen.getByLabelText('Email'), 'grace@example.com')
    await user.click(screen.getByLabelText('Stock'))
    await user.click(screen.getByLabelText('Cliente'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        nombre: 'Grace',
        apellido: 'Lovelace',
        email: 'grace@example.com',
        roles: ['STOCK'],
      }),
    )
  })

  it('displays field-level 400 errors next to their inputs', () => {
    render(
      <UserEditForm
        initialValues={initialValues}
        onSubmit={vi.fn()}
        error={apiError(400, {
          errors: [
            { field: 'body.email', message: 'El email ya no es válido.' },
            { field: 'body.roles.0', message: 'Rol inválido.' },
          ],
        })}
      />,
    )

    expect(screen.getByText('El email ya no es válido.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Rol inválido.')).toBeInTheDocument()
  })

  it('shows a 409 conflict message while preserving the entered values', () => {
    render(
      <UserEditForm
        initialValues={initialValues}
        onSubmit={vi.fn()}
        error={apiError(409, { detail: 'Email already registered' })}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(DUPLICATE_EMAIL_MESSAGE)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ada')
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com')
    expect(screen.getByLabelText('Cliente')).toBeChecked()
  })

  it('calls onCancel from the secondary action', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    render(
      <UserEditForm initialValues={initialValues} onSubmit={vi.fn()} onCancel={onCancel} />,
    )

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
