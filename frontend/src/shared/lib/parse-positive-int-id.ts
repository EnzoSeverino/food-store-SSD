export function parsePositiveIntId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) {
    return null
  }

  const parsed = Number(raw)

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}
