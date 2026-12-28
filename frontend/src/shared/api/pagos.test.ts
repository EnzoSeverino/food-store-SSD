import { describe, expect, it, vi } from 'vitest'

import { api } from './client'
import { crearPago, getPago, sincronizarPago, type PagoResponse } from './pagos'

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

const pago: PagoResponse = {
  id: 1,
  pedido_id: 15,
  mp_payment_id: 'ORD-123',
  mp_status: 'approved',
  mp_status_detail: 'accredited',
  external_reference: '15',
  monto: 2550,
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:01:00Z',
}

describe('pagos api', () => {
  it('posts a payment creation payload to /pagos/crear and returns the attempt', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: pago } as never)
    const payload = {
      pedido_id: 15,
      card_token: 'card-token-abc',
      payment_method_id: 'master',
      payment_type_id: 'debit_card' as const,
      installments: 1,
      issuer_id: 'issuer-9',
    }

    const result = await crearPago(payload)

    expect(mockedApi.post).toHaveBeenCalledWith('/pagos/crear', payload)
    expect(result).toEqual(pago)
  })

  it('preserves v2 incidence fields returned by /pagos/{pedidoId}', async () => {
    const withIncidence: PagoResponse = {
      ...pago,
      requiere_reembolso: true,
      incidencia_motivo: 'Insufficient stock after payment approval',
    }
    mockedApi.get.mockResolvedValueOnce({ data: withIncidence } as never)

    const result = await getPago(15)

    expect(mockedApi.get).toHaveBeenCalledWith('/pagos/15')
    expect(result.requiere_reembolso).toBe(true)
    expect(result.incidencia_motivo).toBe('Insufficient stock after payment approval')
  })

  it('gets the latest payment attempt from /pagos/{pedidoId}', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: pago } as never)

    const result = await getPago(15)

    expect(mockedApi.get).toHaveBeenCalledWith('/pagos/15')
    expect(result).toEqual(pago)
  })

  it('posts to /pagos/{pedidoId}/sincronizar to reconcile payment status', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: pago } as never)

    const result = await sincronizarPago(15)

    expect(mockedApi.post).toHaveBeenCalledWith('/pagos/15/sincronizar')
    expect(result).toEqual(pago)
  })
})
