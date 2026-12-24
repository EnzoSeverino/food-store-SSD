import type { ConfiguracionItem } from '@/shared/api'

export const NO_AUDIT_LABEL = 'Sin actualizaciones'
export const UNKNOWN_ACTOR_LABEL = 'Usuario desconocido'

export function formatAuditTimestamp(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
}

export function formatConfigAudit(
  item: Pick<ConfiguracionItem, 'actualizado_por' | 'actualizado_en'>,
): string {
  if (!item.actualizado_en) {
    return NO_AUDIT_LABEL
  }

  const actor = item.actualizado_por?.trim() || UNKNOWN_ACTOR_LABEL

  return `${actor} · ${formatAuditTimestamp(item.actualizado_en)}`
}
