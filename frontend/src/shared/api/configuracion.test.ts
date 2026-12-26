import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from './client'
import {
  getConfiguracion,
  getPublicConfiguracion,
  updateConfiguracion,
  type ConfiguracionResponse,
  type PublicConfiguracion,
} from './configuracion'
import * as publicApi from './index'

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

const response: ConfiguracionResponse = {
  items: [
    {
      clave: 'costo_envio',
      valor: '50.00',
      tipo: 'decimal',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
    {
      clave: 'zona_entrega',
      valor: 'Rosario',
      tipo: 'texto',
      actualizado_por_id: 7,
      actualizado_por: 'Ada Lovelace',
      actualizado_en: '2026-12-24T15:30:00Z',
    },
  ],
}

beforeEach(() => {
  mockedApi.get.mockReset()
  mockedApi.put.mockReset()
})

describe('configuracion api client', () => {
  it('gets the configuration with GET /admin/configuracion', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: response } as never)

    const result = await getConfiguracion()

    expect(mockedApi.get).toHaveBeenCalledWith('/admin/configuracion')
    expect(result).toBe(response)
  })

  it('updates the configuration with PUT /admin/configuracion and the given payload', async () => {
    mockedApi.put.mockResolvedValueOnce({ data: response } as never)
    const payload = { items: [{ clave: 'costo_envio', valor: '75.00' }] }

    const result = await updateConfiguracion(payload)

    expect(mockedApi.put).toHaveBeenCalledWith('/admin/configuracion', payload)
    expect(result).toBe(response)
  })

  it('gets the public operational configuration with GET /configuracion/publica', async () => {
    const publicConfig: PublicConfiguracion = {
      costo_envio: 50,
      horario_atencion: 'Lunes a domingo 09:00 a 23:00',
      mensaje_sistema: 'Abierto',
      zona_entrega: 'CABA',
    }
    mockedApi.get.mockResolvedValueOnce({ data: publicConfig } as never)

    const result = await getPublicConfiguracion()

    expect(mockedApi.get).toHaveBeenCalledWith('/configuracion/publica', {
      skipErrorToast: true,
    })
    expect(result).toEqual(publicConfig)
  })

  it('re-exports the configuration functions from the shared api entry point', () => {
    expect(publicApi.getConfiguracion).toBe(getConfiguracion)
    expect(publicApi.getPublicConfiguracion).toBe(getPublicConfiguracion)
    expect(publicApi.updateConfiguracion).toBe(updateConfiguracion)
  })
})
