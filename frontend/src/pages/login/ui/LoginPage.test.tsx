import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'
import { INVALID_CREDENTIALS_MESSAGE } from '@/features/auth'
import { useAuthStore } from '@/shared/stores/auth-store'

import { LoginPage } from './LoginPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    login: vi.fn(),
    me: vi.fn(),
  }
})

import { login, me } from '@/shared/api'

const mockedLogin = vi.mocked(login)
const mockedMe = vi.mocked(me)

const tokens = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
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

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/" element={<div>Inicio</div>} />
          <Route path="/login" element={<LoginPage />} />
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

describe('LoginPage', () => {
  it('navigates home and hydrates the session after a successful login', async () => {
    const actor = createUserEvent()
    mockedLogin.mockResolvedValue(tokens)
    mockedMe.mockResolvedValue(user)
    renderPage()

    await submitValidCredentials(actor)

    expect(await screen.findByText('Inicio')).toBeInTheDocument()
    expect(useAuthStore.getState().user).toEqual(user)
  })

  it('stays on the page and shows the credentials message on 401', async () => {
    const actor = createUserEvent()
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
})

function createUserEvent() {
  return userEvent.setup()
}
