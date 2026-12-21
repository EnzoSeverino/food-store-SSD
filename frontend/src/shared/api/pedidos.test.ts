import { describe, expect, it, vi } from 'vitest'

import { api } from './client'
import { crearPedido, validarPedido } from './pedidos'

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

describe('pedidos api', () => {
  it('posts an order to /pedidos and returns the created order', async () => {
    const created = {
      id: 15,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'MERCADOPAGO',
      subtotal: 2500,
      costo_envio: 50,
      total: 2550,
      notas: null,
      direccion_snapshot: {
        direccion_id: 4,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: '2B',
        ciudad: 'Springfield',
        codigo_postal: '1234',
      },
      items: [
        {
          producto_id: 10,
          nombre_snapshot: 'Milanesa',
          precio_snapshot: 1250,
          cantidad: 2,
          personalizacion: [5],
          nota: null,
          subtotal: 2500,
        },
      ],
      created_at: '2026-12-21T12:00:00Z',
    }
    mockedApi.post.mockResolvedValueOnce({ data: created } as never)

    const payload = {
      direccion_id: 4,
      forma_pago_codigo: 'MERCADOPAGO',
      notas: 'Tocar timbre',
      items: [
        {
          producto_id: 10,
          cantidad: 2,
          exclusiones: [5],
          precio_unitario: 1250,
        },
      ],
    }
    const result = await crearPedido(payload)

    expect(mockedApi.post).toHaveBeenCalledWith('/pedidos', payload)
    expect(result).toEqual(created)
  })

  it('posts validation requests to /pedidos/validar and returns findings', async () => {
    const validation = {
      valido: false,
      cambios_precio: [
        { producto_id: 10, nombre: 'Milanesa', precio_carrito: 1000, precio_actual: 1200 },
      ],
      problemas: [
        {
          producto_id: 11,
          nombre: 'Empanada',
          codigo: 'stock_insuficiente',
          cantidad_solicitada: 3,
          stock_disponible: 2,
        },
      ],
      subtotal: 1200,
      costo_envio: 50,
      total: 1250,
    }
    mockedApi.post.mockResolvedValueOnce({ data: validation } as never)

    const payload = {
      items: [
        { producto_id: 10, cantidad: 1, precio_unitario: 1000 },
        { producto_id: 11, cantidad: 3, exclusiones: [2], precio_unitario: 300 },
      ],
    }
    const result = await validarPedido(payload)

    expect(mockedApi.post).toHaveBeenCalledWith('/pedidos/validar', payload)
    expect(result).toEqual(validation)
  })
})
