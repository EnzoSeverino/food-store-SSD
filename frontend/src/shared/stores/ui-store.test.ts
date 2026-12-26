import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  LEGACY_UI_STORAGE_KEY,
  purgeLegacyUiStorage,
  useUiStore,
} from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

const initialState = useUiStore.getInitialState()

beforeEach(() => {
  localStorage.clear()
  useUiStore.setState(initialState, true)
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

  it('keeps sidebar, cart drawer and toasts strictly in memory without persisting to localStorage', () => {
    useUiStore.getState().setSidebarOpen(true)
    useUiStore.getState().openCartDrawer()
    useUiStore.getState().pushToast({ message: 'Aviso' })

    expect(localStorage.getItem(LEGACY_UI_STORAGE_KEY)).toBeNull()
  })

  it('opens and closes the cart drawer and resets via resetStores', () => {
    useUiStore.getState().openCartDrawer()
    expect(useUiStore.getState().cartDrawerOpen).toBe(true)

    useUiStore.getState().closeCartDrawer()
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)

    useUiStore.getState().openCartDrawer()
    resetStores()
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
  })

  it('purges legacy food-store-ui entries on helper call and module initialization', async () => {
    localStorage.setItem(LEGACY_UI_STORAGE_KEY, JSON.stringify({ state: { theme: 'dark' } }))
    purgeLegacyUiStorage()
    expect(localStorage.getItem(LEGACY_UI_STORAGE_KEY)).toBeNull()

    localStorage.setItem(LEGACY_UI_STORAGE_KEY, JSON.stringify({ state: { theme: 'dark' } }))
    vi.resetModules()
    const { useUiStore: fresh } = await import('@/shared/stores/ui-store')

    expect(localStorage.getItem(LEGACY_UI_STORAGE_KEY)).toBeNull()
    expect(fresh.getState().sidebarOpen).toBe(false)
    expect(fresh.getState().toasts).toEqual([])
  })
})
