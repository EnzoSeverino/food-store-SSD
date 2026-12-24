import type {
  ActualizarConfiguracionItemPayload,
  ActualizarConfiguracionPayload,
  ConfiguracionItem,
  ConfiguracionTipo,
} from '@/shared/api'

export const DECIMAL_ERROR_MESSAGE =
  'Ingresá un número entre 0 y 99999999.99 con hasta dos decimales.'
export const TEXT_EMPTY_ERROR_MESSAGE = 'Ingresá un valor.'
export const TEXT_TOO_LONG_ERROR_MESSAGE = 'El valor no puede superar los 200 caracteres.'

const DECIMAL_PATTERN = /^\d+(\.\d{1,2})?$/
const DECIMAL_MAX = 99999999.99
const TEXT_MAX_LENGTH = 200

export function validateConfigValue(tipo: ConfiguracionTipo, valor: string): string | null {
  const cleaned = valor.trim()

  if (tipo === 'decimal') {
    if (!DECIMAL_PATTERN.test(cleaned)) {
      return DECIMAL_ERROR_MESSAGE
    }

    return Number(cleaned) > DECIMAL_MAX ? DECIMAL_ERROR_MESSAGE : null
  }

  if (!cleaned) {
    return TEXT_EMPTY_ERROR_MESSAGE
  }

  return cleaned.length > TEXT_MAX_LENGTH ? TEXT_TOO_LONG_ERROR_MESSAGE : null
}

export function normalizeConfigValue(tipo: ConfiguracionTipo, valor: string): string {
  const cleaned = valor.trim()

  if (tipo !== 'decimal') {
    return cleaned
  }

  const [integerPart, decimalPart = ''] = cleaned.split('.')
  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, '') || '0'

  return `${normalizedInteger}.${decimalPart.padEnd(2, '0')}`
}

export type ConfigOriginItem = Pick<ConfiguracionItem, 'clave' | 'tipo' | 'valor'>

export function buildConfigUpdatePayload(
  items: ConfigOriginItem[],
  drafts: Record<string, string>,
): ActualizarConfiguracionPayload | null {
  const changed: ActualizarConfiguracionItemPayload[] = []

  for (const item of items) {
    const draft = drafts[item.clave]

    if (draft === undefined || validateConfigValue(item.tipo, draft) !== null) {
      continue
    }

    const normalized = normalizeConfigValue(item.tipo, draft)

    if (normalized !== item.valor) {
      changed.push({ clave: item.clave, valor: normalized })
    }
  }

  return changed.length > 0 ? { items: changed } : null
}
