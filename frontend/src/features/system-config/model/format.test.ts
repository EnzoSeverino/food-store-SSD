import { describe, expect, it } from 'vitest'

import {
  NO_AUDIT_LABEL,
  UNKNOWN_ACTOR_LABEL,
  formatAuditTimestamp,
  formatConfigAudit,
} from './format'

describe('formatAuditTimestamp', () => {
  it('returns the raw value when it is not a valid date', () => {
    expect(formatAuditTimestamp('not-a-date')).toBe('not-a-date')
  })

  it('formats valid ISO timestamps with es-AR short date and time', () => {
    expect(formatAuditTimestamp('2026-12-24T12:30:00Z')).toMatch(
      /\d{1,2}\/\d{1,2}\/\d{2,4}.*\d{1,2}:\d{2}/,
    )
  })
})

describe('formatConfigAudit', () => {
  it('shows the empty label when the key was never updated', () => {
    expect(formatConfigAudit({ actualizado_por: null, actualizado_en: null })).toBe(
      NO_AUDIT_LABEL,
    )
  })

  it('shows the actor display name and formatted timestamp', () => {
    const text = formatConfigAudit({
      actualizado_por: 'Ada Lovelace',
      actualizado_en: '2026-12-24T12:30:00Z',
    })

    expect(text.startsWith('Ada Lovelace · ')).toBe(true)
    expect(text).toMatch(/\d{1,2}\/\d{1,2}\/\d{2,4}.*\d{1,2}:\d{2}/)
  })

  it('falls back to the unknown actor label when the actor is null or blank', () => {
    const expectedPrefix = `${UNKNOWN_ACTOR_LABEL} · `

    expect(
      formatConfigAudit({ actualizado_por: null, actualizado_en: '2026-12-24T12:30:00Z' }).startsWith(
        expectedPrefix,
      ),
    ).toBe(true)
    expect(
      formatConfigAudit({ actualizado_por: '   ', actualizado_en: '2026-12-24T12:30:00Z' }).startsWith(
        expectedPrefix,
      ),
    ).toBe(true)
  })
})
