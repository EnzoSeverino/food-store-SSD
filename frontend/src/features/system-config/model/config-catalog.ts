import type { ConfiguracionTipo } from '@/shared/api'

export interface ConfigCatalogEntry {
  label: string
  description: string
}

export interface ConfigInputAttributes {
  type: 'number' | 'text'
  step?: string
  inputMode?: 'decimal'
}

export const CONFIG_CATALOG: Record<string, ConfigCatalogEntry> = {
  costo_envio: {
    label: 'Costo de envío',
    description: 'Costo que se suma al total de cada pedido.',
  },
  horario_atencion: {
    label: 'Horario de atención',
    description: 'Días y horarios en que atendemos el local.',
  },
  mensaje_sistema: {
    label: 'Mensaje del sistema',
    description: 'Mensaje visible para los clientes.',
  },
  zona_entrega: {
    label: 'Zona de entrega',
    description: 'Zona donde realizamos las entregas.',
  },
}

export function configLabel(clave: string): string {
  return CONFIG_CATALOG[clave]?.label ?? clave
}

export function configDescription(clave: string): string {
  return CONFIG_CATALOG[clave]?.description ?? ''
}

export function configInputAttributes(tipo: ConfiguracionTipo): ConfigInputAttributes {
  if (tipo === 'decimal') {
    return { type: 'number', step: '0.01', inputMode: 'decimal' }
  }

  return { type: 'text' }
}
