import { describe, expect, it } from 'vitest'

import { formatAddressSnapshot, formatOrderDate, paymentMethodLabel } from './format'

describe('order visibility format helpers', () => {
  it('formats valid order dates and falls back to the raw value for invalid dates', () => {
    const valid = formatOrderDate('2026-12-21T12:00:00Z')

    expect(valid).not.toBe('2026-12-21T12:00:00Z')
    expect(valid).not.toMatch(/Invalid/i)
    expect(formatOrderDate('not-a-date')).toBe('not-a-date')
  })

  it('maps known payment methods to labels and falls back to the code', () => {
    expect(paymentMethodLabel('MERCADOPAGO')).toBe('MercadoPago')
    expect(paymentMethodLabel('EFECTIVO')).toBe('Efectivo')
    expect(paymentMethodLabel('TRANSFERENCIA')).toBe('Transferencia')
    expect(paymentMethodLabel('OTRO')).toBe('OTRO')
  })

  it('formats an address snapshot with and without an apartment', () => {
    expect(
      formatAddressSnapshot({
        direccion_id: 1,
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: '2B',
        ciudad: 'Springfield',
        codigo_postal: '1234',
      }),
    ).toBe('Av. Siempre Viva 742, 2B, Springfield (1234)')

    expect(
      formatAddressSnapshot({
        direccion_id: 1,
        calle: 'Calle Secundaria',
        numero: '100',
        piso_departamento: null,
        ciudad: 'Ciudad',
        codigo_postal: '1111',
      }),
    ).toBe('Calle Secundaria 100, Ciudad (1111)')
  })
})
