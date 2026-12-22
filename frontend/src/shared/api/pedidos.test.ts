import { describe, expect, it, vi } from 'vitest'

import { api } from './client'
import {
  avanzarEstado,
  crearPedido,
  getPedido,
  getPedidos,
  obtenerHistorial,
  validarPedido,
} from './pedidos'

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

  it('gets the order list from /pedidos with query params', async () => {
    const list = {
      items: [
        {
          id: 15,
          estado_codigo: 'CONFIRMADO',
          total: 2550,
          created_at: '2026-12-21T12:00:00Z',
          cantidad_items: 2,
          cliente_nombre: 'Ada Lovelace',
        },
      ],
      total: 1,
      skip: 0,
      limit: 10,
    }
    mockedApi.get.mockResolvedValueOnce({ data: list } as never)
    const params = {
      skip: 0,
      limit: 10,
      estado: 'CONFIRMADO' as const,
      desde: '2026-12-01',
      hasta: '2026-12-21',
      busqueda: 'Ada',
    }

    const result = await getPedidos(params)

    expect(mockedApi.get).toHaveBeenCalledWith('/pedidos', { params })
    expect(result).toEqual(list)
  })

  it('gets one order detail from /pedidos/{id}', async () => {
    const detail = {
      id: 15,
      estado_codigo: 'EN_PREP',
      forma_pago_codigo: 'EFECTIVO',
      notas: null,
      direccion_snapshot: {
        direccion_id: 4,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: null,
        ciudad: 'Springfield',
        codigo_postal: '1234',
      },
      cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@example.com' },
      items: [
        {
          producto_id: 10,
          nombre_snapshot: 'Milanesa',
          precio_snapshot: 1250,
          cantidad: 2,
          personalizacion: [5],
          exclusiones: [{ ingrediente_id: 5, nombre: 'Cebolla' }],
          nota: null,
          subtotal: 2500,
        },
      ],
      historial: [],
      subtotal: 2500,
      costo_envio: 50,
      total: 2550,
      pago: null,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    }
    mockedApi.get.mockResolvedValueOnce({ data: detail } as never)

    const result = await getPedido(15)

    expect(mockedApi.get).toHaveBeenCalledWith('/pedidos/15')
    expect(result).toEqual(detail)
    expect(result.pago).toBeNull()
  })

  it('gets an order detail including its latest payment attempt', async () => {
    const payment = {
      id: 3,
      pedido_id: 15,
      mp_payment_id: 'ORD-123',
      mp_status: 'approved' as const,
      mp_status_detail: 'accredited',
      external_reference: '15',
      monto: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:01:00Z',
    }
    const detail = {
      id: 15,
      estado_codigo: 'CONFIRMADO',
      forma_pago_codigo: 'MERCADOPAGO',
      notas: null,
      direccion_snapshot: {
        direccion_id: 4,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: null,
        ciudad: 'Springfield',
        codigo_postal: '1234',
      },
      cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@example.com' },
      items: [],
      historial: [],
      subtotal: 2500,
      costo_envio: 50,
      total: 2550,
      pago: payment,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    }
    mockedApi.get.mockResolvedValueOnce({ data: detail } as never)

    const result = await getPedido(15)

    expect(result.pago).toEqual(payment)
  })

  it('gets an order history from /pedidos/{id}/historial', async () => {
    const history = [
      {
        id: 1,
        pedido_id: 15,
        estado_desde: null,
        estado_nuevo: 'PENDIENTE',
        usuario_id: 7,
        actor: 'Ada Lovelace',
        motivo: null,
        created_at: '2026-12-21T12:00:00Z',
      },
      {
        id: 2,
        pedido_id: 15,
        estado_desde: 'PENDIENTE',
        estado_nuevo: 'CONFIRMADO',
        usuario_id: null,
        actor: 'SISTEMA',
        motivo: 'Pago confirmado',
        created_at: '2026-12-21T12:01:00Z',
      },
    ]
    mockedApi.get.mockResolvedValueOnce({ data: history } as never)

    const result = await obtenerHistorial(15)

    expect(mockedApi.get).toHaveBeenCalledWith('/pedidos/15/historial')
    expect(result).toEqual(history)
  })

  it('patches an order state to /pedidos/{id}/estado and returns the updated order', async () => {
    const updated = {
      id: 15,
      estado_codigo: 'EN_PREP',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:05:00Z',
    }
    mockedApi.patch.mockResolvedValueOnce({ data: updated } as never)

    const result = await avanzarEstado(15, { nuevo_estado: 'EN_PREP' })

    expect(mockedApi.patch).toHaveBeenCalledWith('/pedidos/15/estado', { nuevo_estado: 'EN_PREP' })
    expect(result).toEqual(updated)
  })

  it('sends the cancellation motive when advancing to CANCELADO', async () => {
    const updated = {
      id: 15,
      estado_codigo: 'CANCELADO',
      total: 2550,
      created_at: '2026-12-21T12:00:00Z',
      updated_at: '2026-12-21T12:06:00Z',
    }
    mockedApi.patch.mockResolvedValueOnce({ data: updated } as never)

    const payload = { nuevo_estado: 'CANCELADO' as const, motivo: 'Cliente desistió' }
    const result = await avanzarEstado(15, payload)

    expect(mockedApi.patch).toHaveBeenCalledWith('/pedidos/15/estado', payload)
    expect(result).toEqual(updated)
  })
})
