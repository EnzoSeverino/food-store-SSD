import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ThemeSync } from '@/app/providers/theme-sync'
import { UI_STORAGE_KEY, useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

beforeEach(() => {
  resetStores()
  document.documentElement.classList.remove('dark')
})

afterEach(() => {
  document.documentElement.classList.remove('dark')
})

describe('ThemeSync', () => {
  it('adds and removes the dark class on the document root when the theme changes', () => {
    render(<ThemeSync />)

    expect(document.documentElement).not.toHaveClass('dark')

    act(() => {
      useUiStore.getState().setTheme('dark')
    })
    expect(document.documentElement).toHaveClass('dark')

    act(() => {
      useUiStore.getState().setTheme('light')
    })
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('reapplies a persisted theme when the store rehydrates', async () => {
    localStorage.setItem(
      UI_STORAGE_KEY,
      JSON.stringify({ state: { theme: 'dark' }, version: 1 }),
    )
    render(<ThemeSync />)

    await act(async () => {
      await useUiStore.persist.rehydrate()
    })

    expect(useUiStore.getState().theme).toBe('dark')
    expect(document.documentElement).toHaveClass('dark')
  })
})
