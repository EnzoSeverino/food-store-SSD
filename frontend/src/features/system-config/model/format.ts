import type { ConfiguracionItem } from '@/shared/api'
import { formatDateTime } from '@/shared/lib'

export { formatDateTime as formatAuditTimestamp }

export const NO_AUDIT_LABEL = 'Sin actualizaciones'
export const UNKNOWN_ACTOR_LABEL = 'Usuario desconocido'

export function formatConfigAudit(
  item: Pick<ConfiguracionItem, 'actualizado_por' | 'actualizado_en'>,
): string {
  if (!item.actualizado_en) {
    return NO_AUDIT_LABEL
  }

  const actor = item.actualizado_por?.trim() || UNKNOWN_ACTOR_LABEL

  return `${actor} · ${formatDateTime(item.actualizado_en)}`
}
