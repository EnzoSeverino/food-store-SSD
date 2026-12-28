const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UTF8_ENCODER = new TextEncoder()

export const NAME_MIN_LENGTH = 2
export const NAME_MAX_LENGTH = 80
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72

export function validateEmail(value: string): string | undefined {
  if (!value.trim()) {
    return 'El email es obligatorio.'
  }

  return EMAIL_PATTERN.test(value.trim()) ? undefined : 'Ingresá un email válido.'
}

export function validatePassword(value: string): string | undefined {
  if (!value) {
    return 'La contraseña es obligatoria.'
  }

  if (value.length < PASSWORD_MIN_LENGTH) {
    return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`
  }

  if (UTF8_ENCODER.encode(value).length > PASSWORD_MAX_BYTES) {
    return `La contraseña no puede superar los ${PASSWORD_MAX_BYTES} bytes.`
  }

  return undefined
}

export function validateName(value: string, label: string): string | undefined {
  const trimmed = value.trim()

  if (!trimmed) {
    return `${label} es obligatorio.`
  }

  if (trimmed.length < NAME_MIN_LENGTH) {
    return `${label} debe tener al menos ${NAME_MIN_LENGTH} caracteres.`
  }

  if (trimmed.length > NAME_MAX_LENGTH) {
    return `${label} no puede superar los ${NAME_MAX_LENGTH} caracteres.`
  }

  return undefined
}
