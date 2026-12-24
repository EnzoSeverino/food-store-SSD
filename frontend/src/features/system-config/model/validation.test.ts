import { describe, expect, it } from 'vitest'

import type { ConfiguracionItem } from '@/shared/api'

import {
  DECIMAL_ERROR_MESSAGE,
  TEXT_EMPTY_ERROR_MESSAGE,
  TEXT_TOO_LONG_ERROR_MESSAGE,
  buildConfigUpdatePayload,
  normalizeConfigValue,
  validateConfigValue,
} from './validation'

const ITEMS: Array<Pick<ConfiguracionItem, 'clave' | 'tipo' | 'valor'>> = [
  { clave: 'costo_envio', tipo: 'decimal', valor: '50.00' },
  { clave: 'horario_atencion', tipo: 'texto', valor: 'Lunes a domingo de 09:00 a 23:00' },
  { clave: 'mensaje_sistema', tipo: 'texto', valor: 'Bienvenido a Food Store' },
  { clave: 'zona_entrega', tipo: 'texto', valor: 'Ciudad Autónoma de Buenos Aires' },
]

describe('validateConfigValue', () => {
  it.each(['0', '60', '60.5', '60.50', '99999999.99', ' 75.25 '])(
    'accepts the valid decimal %s',
    (valor) => {
      expect(validateConfigValue('decimal', valor)).toBeNull()
    },
  )

  it.each(['-1', '1.234', 'abc', '', '   ', '100000000', '1e3', '1,5', '.5', '5.'])(
    'rejects the invalid decimal %s',
    (valor) => {
      expect(validateConfigValue('decimal', valor)).toBe(DECIMAL_ERROR_MESSAGE)
    },
  )

  it('accepts trimmed text up to 200 characters', () => {
    expect(validateConfigValue('texto', 'Hola')).toBeNull()
    expect(validateConfigValue('texto', `  ${'a'.repeat(200)}  `)).toBeNull()
  })

  it('rejects empty, whitespace-only and over-200-character text', () => {
    expect(validateConfigValue('texto', '')).toBe(TEXT_EMPTY_ERROR_MESSAGE)
    expect(validateConfigValue('texto', '   ')).toBe(TEXT_EMPTY_ERROR_MESSAGE)
    expect(validateConfigValue('texto', 'a'.repeat(201))).toBe(TEXT_TOO_LONG_ERROR_MESSAGE)
  })
})

describe('normalizeConfigValue', () => {
  it.each([
    ['60', '60.00'],
    ['60.5', '60.50'],
    [' 0 ', '0.00'],
    ['007.5', '7.50'],
    ['99999999.99', '99999999.99'],
  ])('normalizes decimal %s to %s', (valor, expected) => {
    expect(normalizeConfigValue('decimal', valor)).toBe(expected)
  })

  it('trims text values', () => {
    expect(normalizeConfigValue('texto', '  Rosario  ')).toBe('Rosario')
  })
})

describe('buildConfigUpdatePayload', () => {
  it('returns only keys whose normalized draft differs from the persisted value', () => {
    const payload = buildConfigUpdatePayload(ITEMS, {
      costo_envio: '60',
      horario_atencion: 'Lunes a domingo de 09:00 a 23:00',
      mensaje_sistema: '  Promo de verano  ',
      zona_entrega: 'Ciudad Autónoma de Buenos Aires',
    })

    expect(payload).toEqual({
      items: [
        { clave: 'costo_envio', valor: '60.00' },
        { clave: 'mensaje_sistema', valor: 'Promo de verano' },
      ],
    })
  })

  it('treats a normalized value equal to the persisted value as unchanged', () => {
    const payload = buildConfigUpdatePayload(ITEMS, {
      costo_envio: '50',
      horario_atencion: '  Lunes a domingo de 09:00 a 23:00  ',
      mensaje_sistema: 'Bienvenido a Food Store',
      zona_entrega: 'Ciudad Autónoma de Buenos Aires',
    })

    expect(payload).toBeNull()
  })

  it('returns null when there are no drafts', () => {
    expect(buildConfigUpdatePayload(ITEMS, {})).toBeNull()
  })

  it('skips invalid drafts and unknown draft keys', () => {
    const payload = buildConfigUpdatePayload(ITEMS, {
      costo_envio: '-5',
      zona_entrega: 'Rosario',
      desconocida: 'x',
    })

    expect(payload).toEqual({ items: [{ clave: 'zona_entrega', valor: 'Rosario' }] })
    expect(buildConfigUpdatePayload(ITEMS, { costo_envio: 'abc' })).toBeNull()
  })
})
