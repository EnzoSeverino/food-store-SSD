import type { MetricGranularidad } from '@/shared/api'
import { formatPrice } from '@/shared/lib'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_RANGE_DAYS = 30
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

const countFormatter = new Intl.NumberFormat('es-AR')

export const GRANULARIDAD_OPTIONS: MetricGranularidad[] = ['dia', 'semana', 'mes']

export const GRANULARIDAD_LABELS: Record<MetricGranularidad, string> = {
  dia: 'Día',
  semana: 'Semana',
  mes: 'Mes',
}

function toUtcDateString(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

/**
 * Returns the last 30 UTC calendar days, inclusive of today, formatted as
 * `YYYY-MM-DD` so date inputs and API params share the same calendar day.
 */
export type MetricDatePreset = '7d' | '30d' | 'month'

export const METRIC_DATE_PRESETS: ReadonlyArray<{ id: MetricDatePreset; label: string }> = [
  { id: '7d', label: 'Últimos 7 días' },
  { id: '30d', label: 'Últimos 30 días' },
  { id: 'month', label: 'Mes actual' },
]

export function defaultDateRange(now: Date = new Date()): { desde: string; hasta: string } {
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const startUtc = todayUtc - (DEFAULT_RANGE_DAYS - 1) * DAY_MS

  return {
    desde: toUtcDateString(new Date(startUtc)),
    hasta: toUtcDateString(new Date(todayUtc)),
  }
}

export function metricDatePresetRange(
  preset: MetricDatePreset,
  now: Date = new Date(),
): { desde: string; hasta: string } {
  if (preset === '30d') {
    return defaultDateRange(now)
  }

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const startUtc =
    preset === '7d'
      ? todayUtc - 6 * DAY_MS
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)

  return {
    desde: toUtcDateString(new Date(startUtc)),
    hasta: toUtcDateString(new Date(todayUtc)),
  }
}

export function isValidMetricRange(
  desde: string | null | undefined,
  hasta: string | null | undefined,
): boolean {
  if (!desde || !hasta) {
    return true
  }

  return desde <= hasta
}

export function formatMetricDate(value: string): string {
  const match = ISO_DATE_PATTERN.exec(value)

  if (!match) {
    return value
  }

  const [, year, month, day] = match

  return `${day}/${month}/${year}`
}

export function formatMetricMoney(value: number): string {
  return formatPrice(value)
}

export function formatMetricCount(value: number): string {
  return countFormatter.format(value)
}
