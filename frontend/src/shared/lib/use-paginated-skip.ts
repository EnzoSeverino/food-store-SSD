import { useCallback, useState } from 'react'

/**
 * Keeps pagination `skip` scoped to a serialized `filterKey` so changing any
 * filter resets `skip` to `0` synchronously during the same render, avoiding
 * an extra request with `(newFilter, staleSkip > 0)`.
 */
export function usePaginatedSkip(filterKey: string) {
  const [state, setState] = useState({ filterKey, skip: 0 })
  const skip = state.filterKey === filterKey ? state.skip : 0

  const setSkip = useCallback(
    (next: number | ((current: number) => number)) => {
      setState((current) => {
        const base = current.filterKey === filterKey ? current.skip : 0
        const raw = typeof next === 'function' ? next(base) : next
        const resolved = Math.max(0, raw)
        return { filterKey, skip: resolved }
      })
    },
    [filterKey],
  )

  return [skip, setSkip] as const
}
