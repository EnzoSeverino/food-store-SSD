import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { ACCOUNT_DISABLED_MESSAGE, INVALID_CREDENTIALS_MESSAGE } from '@/features/auth'
import { RegisterPage } from '@/pages/register'
import { useAuthStore } from '@/shared/stores/auth-store'

import { LoginPage } from './LoginPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    login: vi.fn(),
    loginWithGoogle: vi.fn(),
    register: vi.fn(),
    me: vi.fn(),
  }
})

import { login, loginWithGoogle, me, register } from '@/shared/api'

const mockedLogin = vi.mocked(login)
const mockedLoginWithGoogle = vi.mocked(loginWithGoogle)
const mockedRegister = vi.mocked(register)
const mockedMe = vi.mocked(me)

const tokens = {
  access_token: 'access-1',
  token_type: 'bearer',
  expires_in: 1800,
}

const user = {
  id: 7,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT' as const],
  created_at: '2026-12-12T00:00:00Z',
}

const adminUser = { ...user, roles: ['ADMIN' as const] }

const initialState = useAuthStore.getInitialState()

function renderPage(state?: Record<string, unknown>) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
        <Routes>
          <Route path="/" element={<div>Inicio</div>} />
          <Route path="/carrito" element={<div>Carrito</div>} />
          <Route path="/admin/metricas" element={<div>Metricas</div>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function submitValidCredentials(actor: ReturnType<typeof userEvent.setup>) {
  await actor.type(screen.getByLabelText('Email'), 'ada@example.com')
  await actor.type(screen.getByLabelText('Contraseña'), 'Secret123')
  await actor.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  vi.clearAllMocks()
})

afterEach(() => {
  delete window.google
  vi.unstubAllEnvs()
})

describe('LoginPage', () => {
  it('navigates home and hydrates the session after a successful login', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage()

    await submitValidCredentials(actor)

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
    expect(useAuthStore.getState().user).toEqual({
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      roles: user.roles,
    })
  })

  it('returns to the destination saved by the guard', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage({ from: '/carrito' })

    await submitValidCredentials(actor)

    expect(await screen.findByText('Carrito')).toBeInTheDocument()
  })

  it('ignores a destination that is not an internal path', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage({ from: '//externo' })

    await submitValidCredentials(actor)

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
  })

  it('ignores the login route as a destination to avoid a loop', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage({ from: '/login' })

    await submitValidCredentials(actor)

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
  })

  it('sends an ADMIN user to the metrics home', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(adminUser)
    renderPage()

    await submitValidCredentials(actor)

    expect(await screen.findByText('Metricas')).toBeInTheDocument()
  })

  it('stays on the page and shows the credentials message on 401', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockRejectedValue(
      new ApiError({
        status: 401,
        type: 'urn:foodstore:error:unauthorized',
        title: 'Unauthorized',
        detail: 'Invalid email or password',
      }),
    )
    renderPage()

    await submitValidCredentials(actor)

    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_CREDENTIALS_MESSAGE)
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('shows the deactivated-account message on 403 and stores no session', async () => {
    const actor = userEvent.setup()
    mockedLogin.mockRejectedValue(
      new ApiError({
        status: 403,
        type: 'urn:foodstore:error:forbidden',
        title: 'Forbidden',
        detail: 'Cuenta desactivada',
      }),
    )
    renderPage()

    await submitValidCredentials(actor)

    expect(await screen.findByRole('alert')).toHaveTextContent(ACCOUNT_DISABLED_MESSAGE)
    expect(screen.getByRole('alert')).not.toHaveTextContent(INVALID_CREDENTIALS_MESSAGE)
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(useAuthStore.getState().user).toBeNull()
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(mockedMe).not.toHaveBeenCalled()
  })

  it('shows segmented auth tabs, editorial illustration and a catalog link', () => {
    renderPage()

    expect(
      screen.getByAltText('Ilustración de chef y repartidor en bicicleta de Food Store'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sabor a tu puerta' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute('href', '/')
  })

  it('preserves location.state.from when switching from login to register tab', async () => {
    const actor = userEvent.setup()
    mockedRegister.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage({ from: '/carrito' })

    await actor.click(screen.getByRole('link', { name: 'Crear cuenta' }))

    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
    await actor.type(screen.getByLabelText('Nombre'), 'Ada')
    await actor.type(screen.getByLabelText('Apellido'), 'Lovelace')
    await actor.type(screen.getByLabelText('Email'), 'ada@example.com')
    await actor.type(screen.getByLabelText('Contraseña'), 'Secret123')
    await actor.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Carrito')).toBeInTheDocument()
  })

  it('logs in with Google credential and shows error when Google account is disabled', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000/api/v1')
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com')
    let capturedCallback: ((response: { credential?: string }) => void) | undefined
    window.google = {
      accounts: {
        id: {
          initialize: (config) => {
            capturedCallback = config.callback
          },
          renderButton: vi.fn(),
        },
      },
    }

    mockedLoginWithGoogle.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        type: 'urn:foodstore:error:forbidden',
        title: 'Forbidden',
        detail: 'Cuenta desactivada',
      }),
    )
    renderPage()

    await screen.findByTestId('google-signin-container')
    capturedCallback?.({ credential: 'disabled-google-token' })
    expect(await screen.findByRole('alert')).toHaveTextContent(ACCOUNT_DISABLED_MESSAGE)
    expect(mockedLoginWithGoogle).toHaveBeenCalledWith({ credential: 'disabled-google-token' })

    mockedLoginWithGoogle.mockResolvedValueOnce(tokens)
    mockedMe.mockResolvedValueOnce(user)
    capturedCallback?.({ credential: 'valid-google-token' })
    expect(await screen.findByText('Inicio')).toBeInTheDocument()
  })
})
