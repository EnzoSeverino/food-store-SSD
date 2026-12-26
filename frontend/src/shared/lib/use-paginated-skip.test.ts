import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { usePaginatedSkip } from './use-paginated-skip'

describe('usePaginatedSkip', () => {
  it('resets skip synchronously to 0 when filterKey changes', () => {
    const { result, rerender } = renderHook(
      ({ filterKey }: { filterKey: string }) => usePaginatedSkip(filterKey),
      { initialProps: { filterKey: 'a' } },
    )

    expect(result.current[0]).toBe(0)

    act(() => {
      result.current[1](20)
    })
    expect(result.current[0]).toBe(20)

    rerender({ filterKey: 'b' })
    expect(result.current[0]).toBe(0)
  })

  it('clamps negative updates to 0 and supports functional updater from reset state', () => {
    const { result, rerender } = renderHook(
      ({ filterKey }: { filterKey: string }) => usePaginatedSkip(filterKey),
      { initialProps: { filterKey: 'a' } },
    )

    act(() => {
      result.current[1](-10)
    })
    expect(result.current[0]).toBe(0)

    act(() => {
      result.current[1](30)
    })
    expect(result.current[0]).toBe(30)

    rerender({ filterKey: 'b' })
    act(() => {
      result.current[1]((current) => current + 10)
    })
    expect(result.current[0]).toBe(10)
  })
})
