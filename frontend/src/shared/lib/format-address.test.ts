import { describe, expect, it } from 'vitest'

import { formatAddress } from './format-address'

describe('formatAddress', () => {
  it('formats an address with piso_departamento', () => {
    expect(
      formatAddress({
        calle: 'Av. Siempre Viva',
        numero: '742',
        piso_departamento: '2B',
        ciudad: 'Springfield',
        codigo_postal: '1234',
      }),
    ).toBe('Av. Siempre Viva 742, 2B, Springfield (1234)')
  })

  it('formats an address without piso_departamento', () => {
    expect(
      formatAddress({
        calle: 'San Martín',
        numero: '100',
        piso_departamento: null,
        ciudad: 'Córdoba',
        codigo_postal: '5000',
      }),
    ).toBe('San Martín 100, Córdoba (5000)')
  })
})
