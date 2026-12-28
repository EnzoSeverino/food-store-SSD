import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { crearPedido, validarPedido } from '@/shared/api'
import type { CartItem } from '@/shared/stores/cart-store'

import {
  buildCrearPedidoPayload,
  buildValidarPedidoPayload,
  exclusionesForItem,
  paymentMethodLabel,
  useCrearPedido,
  useValidarPedido,
} from './use-checkout'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    crearPedido: vi.fn(),
    validarPedido: vi.fn(),
  }
})

const mockedCrearPedido = vi.mocked(crearPedido)
const mockedValidarPedido = vi.mocked(validarPedido)

function wrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

const lineWithCustomization: CartItem = {
  productoId: 10,
  producto: { id: 10, nombre: 'Milanesa', precio: 1250 },
  cantidad: 2,
  personalizacion: { exclusiones: [7, 3, 7], nota: '  Sin cebolla ' },
}

const plainLine: CartItem = {
  productoId: 11,
  producto: { id: 11, nombre: 'Papas', precio: 500 },
  cantidad: 1,
  personalizacion: null,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('checkout payload mapping', () => {
  it('sorts and dedupes exclusions for validation payloads', () => {
    expect(exclusionesForItem(lineWithCustomization)).toEqual([3, 7])
    expect(exclusionesForItem(plainLine)).toEqual([])

    expect(buildValidarPedidoPayload([lineWithCustomization, plainLine])).toEqual({
      items: [
        { producto_id: 10, cantidad: 2, exclusiones: [3, 7], precio_unitario: 1250 },
        { producto_id: 11, cantidad: 1, exclusiones: [], precio_unitario: 500 },
      ],
    })
  })

  it('maps cart lines, address, payment method and optional notes for creation', () => {
    expect(
      buildCrearPedidoPayload({
        items: [lineWithCustomization, plainLine],
        direccionId: 4,
        formaPago: 'EFECTIVO',
        notas: '  Tocar timbre  ',
      }),
    ).toEqual({
      direccion_id: 4,
      forma_pago_codigo: 'EFECTIVO',
      notas: 'Tocar timbre',
      items: [
        {
          producto_id: 10,
          cantidad: 2,
          exclusiones: [3, 7],
          nota: 'Sin cebolla',
          precio_unitario: 1250,
        },
        {
          producto_id: 11,
          cantidad: 1,
          exclusiones: [],
          precio_unitario: 500,
        },
      ],
    })
  })

  it('omits empty notes and absent line notes', () => {
    const payload = buildCrearPedidoPayload({
      items: [plainLine],
      direccionId: 1,
      formaPago: 'MERCADOPAGO',
      notas: '   ',
    })

    expect(payload).toEqual({
      direccion_id: 1,
      forma_pago_codigo: 'MERCADOPAGO',
      items: [{ producto_id: 11, cantidad: 1, exclusiones: [], precio_unitario: 500 }],
    })
    expect(payload.notas).toBeUndefined()
    expect(payload.items[0].nota).toBeUndefined()
  })

  it('labels payment methods', () => {
    expect(paymentMethodLabel('MERCADOPAGO')).toBe('MercadoPago')
    expect(paymentMethodLabel('EFECTIVO')).toBe('Efectivo')
    expect(paymentMethodLabel('TRANSFERENCIA')).toBe('Transferencia')
    expect(paymentMethodLabel('OTHER')).toBe('OTHER')
  })
})

describe('checkout mutations', () => {
  it('validates a cart and exposes success state', async () => {
    const response = {
      valido: true,
      cambios_precio: [],
      problemas: [],
      subtotal: 3000,
      costo_envio: 50,
      total: 3050,
    }
    mockedValidarPedido.mockResolvedValueOnce(response)

    const { result } = renderHook(() => useValidarPedido(), { wrapper: wrapper() })
    const payload = buildValidarPedidoPayload([lineWithCustomization, plainLine])

    await act(async () => {
      await result.current.mutateAsync(payload)
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedValidarPedido).toHaveBeenCalledWith(payload)
    expect(result.current.data).toEqual(response)
  })

  it('creates an order and exposes error state', async () => {
    const failure = new Error('conflict')
    mockedCrearPedido.mockRejectedValueOnce(failure)

    const { result } = renderHook(() => useCrearPedido(), { wrapper: wrapper() })
    const payload = buildCrearPedidoPayload({
      items: [plainLine],
      direccionId: 2,
      formaPago: 'TRANSFERENCIA',
    })

    await act(async () => {
      await expect(result.current.mutateAsync(payload)).rejects.toThrow('conflict')
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockedCrearPedido).toHaveBeenCalledWith(payload)
    expect(result.current.error).toBe(failure)
  })

  it('exposes created order data and invalidates pedidos, productos and metricas on success', async () => {
    const created = {
      id: 9,
      estado_codigo: 'PENDIENTE',
      forma_pago_codigo: 'EFECTIVO',
      subtotal: 500,
      costo_envio: 50,
      total: 550,
      notas: null,
      direccion_snapshot: {
        direccion_id: 2,
        calle: 'Calle',
        numero: '1',
        piso_departamento: null,
        ciudad: 'C',
        codigo_postal: '1000',
      },
      items: [],
      created_at: '2026-12-21T12:00:00Z',
    }
    mockedCrearPedido.mockResolvedValueOnce(created)
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
    })
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCrearPedido(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    })
    const payload = buildCrearPedidoPayload({
      items: [plainLine],
      direccionId: 2,
      formaPago: 'EFECTIVO',
    })

    await act(async () => {
      await result.current.mutateAsync(payload)
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(created)
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['pedidos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['productos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'metricas'] })
  })
})
