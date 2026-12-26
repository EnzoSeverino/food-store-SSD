import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { PerfilPage } from './PerfilPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    changeMyPassword: vi.fn(),
  }
})

import { getMyProfile, updateMyProfile, changeMyPassword } from '@/shared/api'

const mockedGetMyProfile = vi.mocked(getMyProfile)
const mockedUpdateMyProfile = vi.mocked(updateMyProfile)
const mockedChangeMyPassword = vi.mocked(changeMyPassword)

const profile = {
  id: 7,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT' as const],
  created_at: '2026-12-12T00:00:00Z',
}

const initialState = useAuthStore.getInitialState()

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PerfilPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  useAuthStore.setState({
    accessToken: 'access-token',
    user: { id: 7, nombre: 'Ada', email: 'ada@example.com', roles: ['CLIENT'] },
  })
  vi.clearAllMocks()
})

describe('PerfilPage', () => {
  it('renders current profile data', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    renderPage()

    expect(await screen.findByText('Mi perfil')).toBeInTheDocument()
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
  })

  it('shows loading state', () => {
    mockedGetMyProfile.mockReturnValue(new Promise(() => {}))
    renderPage()

    expect(screen.getByText('Cargando perfil...')).toBeInTheDocument()
  })

  it('shows error state when profile fails to load', async () => {
    mockedGetMyProfile.mockRejectedValue(new Error('fail'))
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el perfil')
  })

  it('successful edit updates displayed data and store', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    const updatedProfile = {
      ...profile,
      nombre: 'Grace',
      apellido: 'Hopper',
      email: 'grace@example.com',
    }
    mockedUpdateMyProfile.mockResolvedValue(updatedProfile)

    const user = userEvent.setup()
    renderPage()

    await screen.findByText('Ada')

    const nombreInput = screen.getByLabelText('Nombre')
    const apellidoInput = screen.getByLabelText('Apellido')
    const emailInput = screen.getByLabelText('Email')

    await user.clear(nombreInput)
    await user.type(nombreInput, 'Grace')
    await user.clear(apellidoInput)
    await user.type(apellidoInput, 'Hopper')
    await user.clear(emailInput)
    await user.type(emailInput, 'grace@example.com')

    const passwordConfirmInput = await screen.findByLabelText(
      'Contraseña actual (para cambiar email)',
    )
    await user.type(passwordConfirmInput, 'Secret123')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(mockedUpdateMyProfile).toHaveBeenCalledTimes(1))
    expect(mockedUpdateMyProfile.mock.calls[0][0]).toEqual({
      nombre: 'Grace',
      apellido: 'Hopper',
      email: 'grace@example.com',
      current_password: 'Secret123',
    })
    expect(await screen.findByText('Grace')).toBeInTheDocument()
    expect(screen.getByText('Hopper')).toBeInTheDocument()
    expect(screen.getByText('grace@example.com')).toBeInTheDocument()
    expect(useAuthStore.getState().user?.nombre).toBe('Grace')
    expect(useAuthStore.getState().user?.email).toBe('grace@example.com')
  })

  it('requires current password locally when changing email', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    const emailInput = screen.getByLabelText('Email')
    await user.clear(emailInput)
    await user.type(emailInput, 'grace@example.com')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('Ingresá tu contraseña actual para cambiar el email.'),
    ).toBeInTheDocument()
    expect(mockedUpdateMyProfile).not.toHaveBeenCalled()
  })

  it('keeps the password form mounted across a second consecutive submission', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    let resolveSecond!: () => void
    mockedChangeMyPassword.mockResolvedValueOnce(undefined).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSecond = resolve
        }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    await user.type(screen.getByLabelText('Contraseña actual'), 'OldPass123')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'NewPass123')
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(await screen.findByText('Contraseña actualizada correctamente.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Contraseña actual'), 'NewPass123')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'NewerPass123')
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    // Form MUST NOT reset while the second request is still pending.
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('NewPass123')
    expect(screen.getByLabelText('Nueva contraseña')).toHaveValue('NewerPass123')

    resolveSecond()
    expect(await screen.findByText('Contraseña actualizada correctamente.')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByLabelText('Contraseña actual')).toHaveValue('')
      expect(screen.getByLabelText('Nueva contraseña')).toHaveValue('')
    })
  })

  it('shows validation/conflict errors on profile edit', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    mockedUpdateMyProfile.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Email already registered',
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Ya existe una cuenta con ese email.')).toBeInTheDocument()
  })

  it('password-change success clears fields', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    mockedChangeMyPassword.mockResolvedValue(undefined)

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    const currentPasswordInput = screen.getByLabelText('Contraseña actual')
    const newPasswordInput = screen.getByLabelText('Nueva contraseña')

    await user.type(currentPasswordInput, 'OldPass123')
    await user.type(newPasswordInput, 'NewPass123')

    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    await waitFor(() => expect(mockedChangeMyPassword).toHaveBeenCalled())
    expect(await screen.findByText('Contraseña actualizada correctamente.')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('')
    expect(screen.getByLabelText('Nueva contraseña')).toHaveValue('')
  })

  it('shows error when current password is incorrect', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    mockedChangeMyPassword.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:foodstore:error:bad_request',
        title: 'Bad Request',
        errors: [
          { field: 'body.current_password', message: 'La contraseña actual es incorrecta.' },
        ],
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    await user.type(screen.getByLabelText('Contraseña actual'), 'WrongPass1')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'NewPass123')
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    expect(await screen.findByText('La contraseña actual es incorrecta.')).toBeInTheDocument()
  })

  it('shows error when new password is invalid', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    mockedChangeMyPassword.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:foodstore:error:bad_request',
        title: 'Bad Request',
        errors: [
          {
            field: 'body.new_password',
            message: 'La contraseña debe tener al menos 8 caracteres.',
          },
        ],
      }),
    )

    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Ada')

    await user.type(screen.getByLabelText('Contraseña actual'), 'OldPass123')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'short')
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    expect(
      await screen.findByText('La contraseña debe tener al menos 8 caracteres.'),
    ).toBeInTheDocument()
  })

  it('shows quick link to /direcciones only for roles with access to addresses', async () => {
    mockedGetMyProfile.mockResolvedValue(profile)
    const { unmount } = renderPage()

    const link = await screen.findByRole('link', { name: 'Gestionar mis direcciones' })
    expect(link).toHaveAttribute('href', '/direcciones')
    unmount()

    useAuthStore.setState({
      accessToken: 'access-token',
      user: { id: 7, nombre: 'Ada', email: 'ada@example.com', roles: ['STOCK'] },
    })
    mockedGetMyProfile.mockResolvedValue({ ...profile, roles: ['STOCK'] })
    renderPage()

    expect(await screen.findByText('Mi perfil')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Gestionar mis direcciones' }),
    ).not.toBeInTheDocument()
  })
})
