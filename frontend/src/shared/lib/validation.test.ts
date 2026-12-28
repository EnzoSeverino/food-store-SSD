import { describe, expect, it } from 'vitest'

import {
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  validateEmail,
  validateName,
  validatePassword,
} from './validation'

describe('validation helpers', () => {
  it('validates email format and requiredness', () => {
    expect(validateEmail('')).toBe('El email es obligatorio.')
    expect(validateEmail('   ')).toBe('El email es obligatorio.')
    expect(validateEmail('invalid')).toBe('Ingresá un email válido.')
    expect(validateEmail('ada@example.com')).toBeUndefined()
  })

  it('validates password min characters and max UTF-8 bytes (72)', () => {
    expect(validatePassword('')).toBe('La contraseña es obligatoria.')
    expect(validatePassword('a'.repeat(PASSWORD_MIN_LENGTH - 1))).toBe(
      `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
    )
    expect(validatePassword('😀😀')).toBe(
      `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
    )
    expect(validatePassword('a'.repeat(PASSWORD_MAX_BYTES))).toBeUndefined()
    expect(validatePassword('a'.repeat(PASSWORD_MAX_BYTES + 1))).toBe(
      `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`,
    )
    // 19 emojis = 76 bytes (> 72) even though length is only 19 characters
    expect(validatePassword('😀'.repeat(19))).toBe(
      `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`,
    )
  })

  it('validates name min and max length', () => {
    expect(validateName('  ', 'El nombre')).toBe('El nombre es obligatorio.')
    expect(validateName('a'.repeat(NAME_MIN_LENGTH - 1), 'El nombre')).toBe(
      `El nombre debe tener al menos ${NAME_MIN_LENGTH} caracteres.`,
    )
    expect(validateName('a'.repeat(NAME_MAX_LENGTH + 1), 'El nombre')).toBe(
      `El nombre no puede superar los ${NAME_MAX_LENGTH} caracteres.`,
    )
    expect(validateName('Ada', 'El nombre')).toBeUndefined()
  })
})
