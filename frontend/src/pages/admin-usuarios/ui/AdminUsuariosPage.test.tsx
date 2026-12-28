import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

import { LAST_ADMIN_MESSAGE, formatRegistrationDate } from '@/features/users-admin'
import {
  ApiError,
  getAdminUsers,
  me,
  setAdminUserStatus,
  updateAdminUser,
  type AdminUser,
  type AdminUserListResponse,
} from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'

import { AdminUsuariosPage } from './AdminUsuariosPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getAdminUsers: vi.fn(),
    updateAdminUser: vi.fn(),
    setAdminUserStatus: vi.fn(),
    me: vi.fn(),
  }
})

const mockedGetAdminUsers = vi.mocked(getAdminUsers)
const mockedUpdateAdminUser = vi.mocked(updateAdminUser)
const mockedSetAdminUserStatus = vi.mocked(setAdminUserStatus)
const mockedMe = vi.mocked(me)
const initialState = useAuthStore.getInitialState()

function makeUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 2,
    nombre: 'Grace',
    apellido: 'Hopper',
    email: 'grace@example.com',
    roles: ['CLIENT', 'STOCK'],
    activo: true,
    created_at: '2026-12-20T12:00:00Z',
    ...overrides,
  }
}

const adminUser = makeUser({
  id: 1,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['ADMIN'],
  activo: true,
  created_at: '2026-12-21T12:00:00Z',
})
const activeGrace = makeUser({ activo: true })
const inactiveGrace = makeUser({ activo: false })

function listOf(items: AdminUser[], total = items.length): AdminUserListResponse {
  return { items, total, skip: 0, limit: 10 }
}

function signInAsAdmin() {
  useAuthStore.setState({
    accessToken: 'access-token',
    user: {
      id: 1,
      nombre: 'Ada',
      email: 'ada@example.com',
      roles: ['ADMIN'],
    },
  })
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminUsuariosPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState(initialState, true)
  signInAsAdmin()
  mockedGetAdminUsers.mockReset()
  mockedUpdateAdminUser.mockReset()
  mockedSetAdminUserStatus.mockReset()
  mockedMe.mockReset()
  mockedGetAdminUsers.mockResolvedValue(listOf([adminUser, activeGrace]))
  mockedMe.mockResolvedValue({
    ...adminUser,
    roles: ['ADMIN'],
  })
})

describe('AdminUsuariosPage', () => {
  it('renders the users table with names, emails, role badges, registration dates and states', async () => {
    mockedGetAdminUsers.mockReset().mockResolvedValue(listOf([adminUser, inactiveGrace], 12))
    renderPage()

    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
    const graceRow = (await screen.findByText('Grace Hopper')).closest('tr')
    expect(graceRow).not.toBeNull()
    const grace = within(graceRow as HTMLTableRowElement)
    expect(grace.getByText('grace@example.com')).toBeInTheDocument()
    expect(grace.getByText('Cliente')).toBeInTheDocument()
    expect(grace.getByText('Stock')).toBeInTheDocument()
    expect(grace.getByText('Inactivo')).toBeInTheDocument()
    expect(grace.getByText(formatRegistrationDate('2026-12-20T12:00:00Z'))).toBeInTheDocument()
    expect(
      grace.getByText(formatRegistrationDate('2026-12-20T12:00:00Z')).closest('time'),
    ).toHaveAttribute('dateTime', '2026-12-20T12:00:00Z')

    const adaRow = screen.getByText('Ada Lovelace').closest('tr')
    const ada = within(adaRow as HTMLTableRowElement)
    expect(ada.getByText('ada@example.com')).toBeInTheDocument()
    expect(ada.getByText('Administrador')).toBeInTheDocument()
    expect(ada.getByText('Activo')).toBeInTheDocument()

    expect(screen.getByText('Total: 12 usuarios')).toBeInTheDocument()
    expect(mockedGetAdminUsers).toHaveBeenCalledWith(
      { skip: 0, limit: 10 },
      { signal: expect.any(AbortSignal) },
    )
  })

  it('sends debounced search and role filters and resets pagination to the first page', async () => {
    const actor = userEvent.setup()
    mockedGetAdminUsers.mockReset().mockResolvedValue(listOf([adminUser, activeGrace], 25))
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(mockedGetAdminUsers).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await chooseSelectOption(actor, screen.getByLabelText('Rol'), 'Stock')
    await waitFor(() =>
      expect(mockedGetAdminUsers).toHaveBeenLastCalledWith(
        {
          skip: 0,
          limit: 10,
          rol: 'STOCK',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )

    await actor.type(screen.getByLabelText('Buscar usuario'), '  Ada  ')
    await waitFor(
      () =>
        expect(mockedGetAdminUsers).toHaveBeenLastCalledWith(
          {
            skip: 0,
            limit: 10,
            rol: 'STOCK',
            busqueda: 'Ada',
          },
          { signal: expect.any(AbortSignal) },
        ),
      { timeout: 2000 },
    )
  })

  it('paginates forward and backward and disables buttons at the bounds', async () => {
    const actor = userEvent.setup()
    mockedGetAdminUsers.mockReset().mockResolvedValue(listOf([adminUser, activeGrace], 12))
    renderPage()
    await screen.findByText('Ada Lovelace')

    const anterior = screen.getByRole('button', { name: 'Anterior' })
    const siguiente = screen.getByRole('button', { name: 'Siguiente' })
    expect(anterior).toBeDisabled()
    expect(siguiente).toBeEnabled()

    await actor.click(siguiente)
    await waitFor(() =>
      expect(mockedGetAdminUsers).toHaveBeenLastCalledWith(
        { skip: 10, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

    await actor.click(screen.getByRole('button', { name: 'Anterior' }))
    await waitFor(() =>
      expect(mockedGetAdminUsers).toHaveBeenLastCalledWith(
        { skip: 0, limit: 10 },
        { signal: expect.any(AbortSignal) },
      ),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled())
  })

  it('shows a loading state and an empty message when there are no users', async () => {
    let resolveList: (value: AdminUserListResponse) => void = () => undefined
    mockedGetAdminUsers.mockReset()
    mockedGetAdminUsers.mockImplementationOnce(
      () =>
        new Promise<AdminUserListResponse>((resolve) => {
          resolveList = resolve
        }),
    )
    renderPage()

    expect(screen.getByText('Cargando usuarios...')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Cargando usuarios...')

    resolveList(listOf([], 0))

    expect(await screen.findByText('No hay usuarios para mostrar.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows an error alert when the list request fails', async () => {
    mockedGetAdminUsers.mockReset().mockRejectedValue(
      new ApiError({
        status: 500,
        type: 'urn:foodstore:error:internal',
        title: 'Internal Server Error',
      }),
    )
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Error interno, intentá de nuevo más tarde',
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('edits a user, submits values and roles, closes the modal and refreshes the list', async () => {
    const actor = userEvent.setup()
    const updatedGrace = { ...activeGrace, nombre: 'Grace B.' }
    mockedGetAdminUsers
      .mockReset()
      .mockResolvedValueOnce(listOf([adminUser, activeGrace]))
      .mockResolvedValueOnce(listOf([adminUser, updatedGrace]))
    mockedUpdateAdminUser.mockResolvedValue(updatedGrace)
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Editar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Editar usuario' })).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Grace')
    expect(within(dialog).getByLabelText('Apellido')).toHaveValue('Hopper')
    expect(within(dialog).getByLabelText('Email')).toHaveValue('grace@example.com')
    expect(within(dialog).getByLabelText('Cliente')).toBeChecked()
    expect(within(dialog).getByLabelText('Stock')).toBeChecked()
    expect(within(dialog).getByLabelText('Administrador')).not.toBeChecked()

    await actor.clear(within(dialog).getByLabelText('Nombre'))
    await actor.type(within(dialog).getByLabelText('Nombre'), 'Grace B.')
    await actor.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(mockedUpdateAdminUser).toHaveBeenCalledWith(2, {
        nombre: 'Grace B.',
        apellido: 'Hopper',
        email: 'grace@example.com',
        roles: ['CLIENT', 'STOCK'],
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByText('Grace B. Hopper')).toBeInTheDocument()
    await waitFor(() => expect(mockedGetAdminUsers).toHaveBeenCalledTimes(2))
  })

  it('deactivates a user after confirmation and refreshes the list', async () => {
    const actor = userEvent.setup()
    mockedGetAdminUsers
      .mockReset()
      .mockResolvedValueOnce(listOf([adminUser, activeGrace]))
      .mockResolvedValueOnce(listOf([adminUser, inactiveGrace]))
    mockedSetAdminUserStatus.mockResolvedValue(inactiveGrace)
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Desactivar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Desactivar usuario' })).toBeInTheDocument()
    await actor.click(within(dialog).getByRole('button', { name: 'Desactivar' }))

    await waitFor(() => expect(mockedSetAdminUserStatus).toHaveBeenCalledWith(2, false))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(
      await screen.findByRole('button', { name: 'Activar usuario Grace Hopper' }),
    ).toBeInTheDocument()
    await waitFor(() => expect(mockedGetAdminUsers).toHaveBeenCalledTimes(2))
  })

  it('activates a user after confirmation and refreshes the list', async () => {
    const actor = userEvent.setup()
    mockedGetAdminUsers
      .mockReset()
      .mockResolvedValueOnce(listOf([adminUser, inactiveGrace]))
      .mockResolvedValueOnce(listOf([adminUser, activeGrace]))
    mockedSetAdminUserStatus.mockResolvedValue(activeGrace)
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Activar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Activar usuario' })).toBeInTheDocument()
    await actor.click(within(dialog).getByRole('button', { name: 'Activar' }))

    await waitFor(() => expect(mockedSetAdminUserStatus).toHaveBeenCalledWith(2, true))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(
      await screen.findByRole('button', { name: 'Desactivar usuario Grace Hopper' }),
    ).toBeInTheDocument()
  })

  it('shows 400 field errors next to inputs while preserving the entered values', async () => {
    const actor = userEvent.setup()
    mockedUpdateAdminUser.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:foodstore:error:validation',
        title: 'Bad Request',
        detail: 'The request is invalid.',
        errors: [
          { field: 'body.email', message: 'Email inválido.' },
          { field: 'body.roles.0', message: 'Rol inválido.' },
        ],
      }),
    )
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Editar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    await actor.clear(within(dialog).getByLabelText('Email'))
    await actor.type(within(dialog).getByLabelText('Email'), 'taken@example.com')
    await actor.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await within(dialog).findByText('Email inválido.')).toBeInTheDocument()
    expect(within(dialog).getByText('Rol inválido.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByLabelText('Email')).toHaveValue('taken@example.com')
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Grace')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a 409 conflict message while preserving the edit form values', async () => {
    const actor = userEvent.setup()
    mockedUpdateAdminUser.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'At least one active ADMIN must remain.',
      }),
    )
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Editar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    await actor.clear(within(dialog).getByLabelText('Nombre'))
    await actor.type(within(dialog).getByLabelText('Nombre'), 'Changed Name')
    await actor.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(LAST_ADMIN_MESSAGE)
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Changed Name')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a 409 conflict message in the status confirmation modal', async () => {
    const actor = userEvent.setup()
    mockedSetAdminUserStatus.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'At least one active ADMIN must remain.',
      }),
    )
    renderPage()
    await screen.findByText('Ada Lovelace')

    await actor.click(screen.getByRole('button', { name: 'Desactivar usuario Grace Hopper' }))
    const dialog = screen.getByRole('dialog')
    await actor.click(within(dialog).getByRole('button', { name: 'Desactivar' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(LAST_ADMIN_MESSAGE)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
