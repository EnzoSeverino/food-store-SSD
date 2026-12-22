import { describe, expect, it, vi } from 'vitest'

import { api } from './client'
import {
  getAdminUsers,
  setAdminUserStatus,
  updateAdminUser,
  type AdminUser,
} from './usuarios-admin'

vi.mock('./client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api, true)

const adminUser: AdminUser = {
  id: 7,
  nombre: 'Ada',
  apellido: 'Lovelace',
  email: 'ada@example.com',
  roles: ['CLIENT'],
  activo: true,
  created_at: '2026-12-21T12:00:00Z',
}

describe('usuarios-admin api', () => {
  it('lists admin users with pagination, search and role filters', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: { items: [adminUser], total: 1, skip: 0, limit: 10 },
    } as never)

    const result = await getAdminUsers({
      skip: 0,
      limit: 10,
      busqueda: 'ada',
      rol: 'CLIENT',
    })

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/usuarios', {
      params: { skip: 0, limit: 10, busqueda: 'ada', rol: 'CLIENT' },
    })
    expect(result.total).toBe(1)
    expect(result.items[0].email).toBe('ada@example.com')
  })

  it('omits undefined and empty params from the list request', async () => {
    mockedApi.get.mockResolvedValue({
      data: { items: [], total: 0, skip: 0, limit: 10 },
    } as never)

    await getAdminUsers({ limit: 10, busqueda: '', rol: undefined })
    await getAdminUsers()

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/admin/usuarios', {
      params: { limit: 10 },
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/admin/usuarios', { params: {} })
  })

  it('updates a user with PUT /admin/usuarios/{id}', async () => {
    mockedApi.put.mockResolvedValueOnce({ data: adminUser } as never)

    const payload = {
      nombre: 'Ada',
      apellido: 'Lovelace',
      email: 'ada@example.com',
      roles: ['STOCK' as const],
    }
    const result = await updateAdminUser(7, payload)

    expect(mockedApi.put).toHaveBeenCalledWith('/admin/usuarios/7', payload)
    expect(result.id).toBe(7)
  })

  it('changes a user status with PATCH /admin/usuarios/{id}/estado', async () => {
    mockedApi.patch.mockResolvedValueOnce({ data: { ...adminUser, activo: false } } as never)

    const result = await setAdminUserStatus(7, false)

    expect(mockedApi.patch).toHaveBeenCalledWith('/admin/usuarios/7/estado', { activo: false })
    expect(result.activo).toBe(false)
  })
})
