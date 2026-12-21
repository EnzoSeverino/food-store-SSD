import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UI_STORAGE_KEY, useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

const initialState = useUiStore.getInitialState()

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

function persistedState(): Record<string, unknown> {
  const raw = localStorage.getItem(UI_STORAGE_KEY)
  return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }).state : {}
}

beforeEach(() => {
  localStorage.clear()
  useUiStore.setState(initialState, true)
})

afterEach(() => {
  Reflect.deleteProperty(window, 'matchMedia')
  vi.unstubAllGlobals()
})

describe('uiStore', () => {
  it('keeps at most three toasts and drops the oldest', () => {
    const store = useUiStore.getState()

    store.pushToast({ message: 'Uno' })
    store.pushToast({ message: 'Dos' })
    store.pushToast({ message: 'Tres' })
    store.pushToast({ message: 'Cuatro' })

    expect(useUiStore.getState().toasts.map((toast) => toast.message)).toEqual([
      'Dos',
      'Tres',
      'Cuatro',
    ])
  })

  it('dismisses a toast by its identifier and keeps the rest', () => {
    const store = useUiStore.getState()
    store.pushToast({ message: 'Uno' })
    store.pushToast({ message: 'Dos' })

    const [first, second] = useUiStore.getState().toasts
    useUiStore.getState().dismissToast(first.id)

    expect(useUiStore.getState().toasts.map((toast) => toast.id)).toEqual([second.id])
  })

  it('persists only the theme', () => {
    useUiStore.getState().setTheme('dark')
    useUiStore.getState().setSidebarOpen(true)
    useUiStore.getState().pushToast({ message: 'Aviso' })

    expect(persistedState()).toEqual({ theme: 'dark' })
  })

  it('opens and closes the cart drawer without persisting it', () => {
    useUiStore.getState().openCartDrawer()
    expect(useUiStore.getState().cartDrawerOpen).toBe(true)
    expect(persistedState()).not.toHaveProperty('cartDrawerOpen')

    useUiStore.getState().closeCartDrawer()
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(persistedState()).not.toHaveProperty('cartDrawerOpen')
  })

  it('resets the cart drawer state through resetStores', () => {
    useUiStore.getState().openCartDrawer()

    resetStores()

    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
  })

  it('rehydrates the persisted theme and starts without transient UI state', async () => {
    useUiStore.getState().setTheme('dark')
    useUiStore.getState().setSidebarOpen(true)
    useUiStore.getState().pushToast({ message: 'Aviso' })
    vi.resetModules()

    const { useUiStore: reloaded } = await import('@/shared/stores/ui-store')

    expect(reloaded.getState().theme).toBe('dark')
    expect(reloaded.getState().sidebarOpen).toBe(false)
    expect(reloaded.getState().toasts).toEqual([])
  })

  it('defaults to the dark system preference when nothing is persisted', async () => {
    stubMatchMedia(true)
    localStorage.clear()
    vi.resetModules()

    const { useUiStore: fresh } = await import('@/shared/stores/ui-store')

    expect(fresh.getState().theme).toBe('dark')
  })

  it('defaults to light when the system does not prefer dark', async () => {
    stubMatchMedia(false)
    localStorage.clear()
    vi.resetModules()

    const { useUiStore: fresh } = await import('@/shared/stores/ui-store')

    expect(fresh.getState().theme).toBe('light')
  })

  it('toggles and sets the theme', () => {
    useUiStore.getState().setTheme('light')

    useUiStore.getState().toggleTheme()
    expect(useUiStore.getState().theme).toBe('dark')

    useUiStore.getState().toggleTheme()
    expect(useUiStore.getState().theme).toBe('light')
  })
})
