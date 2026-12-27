import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { EMAIL_TAKEN_MESSAGE } from '@/features/auth'
import { useAuthStore } from '@/shared/stores/auth-store'

import { RegisterPage } from './RegisterPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    me: vi.fn(),
  }
})

import { loginWithGoogle, me, register } from '@/shared/api'

const mockedRegister = vi.mocked(register)
const mockedLoginWithGoogle = vi.mocked(loginWithGoogle)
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

const initialState = useAuthStore.getInitialState()

function renderPage(state?: Record<string, unknown>) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/register', state }]}>
        <Routes>
          <Route path="/" element={<div>Inicio</div>} />
          <Route path="/carrito" element={<div>Carrito</div>} />
          <Route path="/register" element={<RegisterPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function submitValidForm(actor: ReturnType<typeof userEvent.setup>) {
  await actor.type(screen.getByLabelText('Nombre'), 'Ada')
  await actor.type(screen.getByLabelText('Apellido'), 'Lovelace')
  await actor.type(screen.getByLabelText('Email'), 'ada@example.com')
  await actor.type(screen.getByLabelText('Contraseña'), 'Secret123')
  await actor.click(screen.getByRole('button', { name: 'Crear cuenta' }))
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

describe('RegisterPage', () => {
  it('navigates home and hydrates the session after a successful registration', async () => {
    const actor = createUserEvent()
    mockedRegister.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage()

    await submitValidForm(actor)

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
    expect(useAuthStore.getState().user).toEqual({
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      roles: user.roles,
    })
  })

  it('stays on the page and shows the conflict message on 409', async () => {
    const actor = createUserEvent()
    mockedRegister.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Email already registered',
      }),
    )
    renderPage()

    await submitValidForm(actor)

    expect(await screen.findByRole('alert')).toHaveTextContent(EMAIL_TAKEN_MESSAGE)
    expect(screen.getByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
  })

  it('shows segmented auth tabs and a catalog link', () => {
    renderPage()

    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute('href', '/')
  })

  it('redirects to location.state.from after successful registration', async () => {
    const actor = createUserEvent()
    mockedRegister.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage({ from: '/carrito' })

    await submitValidForm(actor)

    expect(await screen.findByText('Carrito')).toBeInTheDocument()
  })

  it('registers or logs in with Google credential from RegisterPage', async () => {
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
    mockedLoginWithGoogle.mockResolvedValueOnce(tokens)
    mockedMe.mockResolvedValueOnce(user)
    renderPage()

    await screen.findByTestId('google-signin-container')
    capturedCallback?.({ credential: 'register-google-token' })

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
    expect(mockedLoginWithGoogle).toHaveBeenCalledWith({ credential: 'register-google-token' })
  })
})

function createUserEvent() {
  return userEvent.setup()
}
