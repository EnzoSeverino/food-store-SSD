import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it } from 'vitest'

import { useAuthStore } from '@/shared/stores/auth-store'
import { CART_STORAGE_KEY, useCartStore } from '@/shared/stores/cart-store'
import { useUiStore } from '@/shared/stores/ui-store'

import { CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, clearSessionState } from './session-cleanup'

function seedDirtySessionState() {
  useAuthStore.getState().login(
    { accessToken: 'token-user-a' },
    {
      id: 1,
      nombre: 'Alice',
      email: 'alice@example.com',
      roles: ['CLIENT'],
    },
  )
  useCartStore.getState().addItem({ id: 10, nombre: 'Burger', precio: 1500 }, 2)
  useUiStore.getState().setSidebarOpen(true)
  useUiStore.getState().openCartDrawer()
  window.sessionStorage.setItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, '42')

  const queryClient = new QueryClient()
  queryClient.setQueryData(['pedidos'], { items: [{ id: 42 }] })

  return queryClient
}

afterEach(() => {
  useAuthStore.getState().logout()
  useCartStore.getState().clearCart()
  window.localStorage.clear()
  window.sessionStorage.clear()
})

describe('clearSessionState', () => {
  it('clears auth, cart, localStorage cart key, confirmation storage, UI drawers and query cache on logout/expiry', () => {
    const queryClient = seedDirtySessionState()
    expect(useCartStore.getState().items).toHaveLength(1)
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).not.toBeNull()

    clearSessionState({ queryClient })

    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
    expect(useCartStore.getState().items).toHaveLength(0)
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    expect(useUiStore.getState().sidebarOpen).toBe(false)
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(queryClient.getQueryData(['pedidos'])).toBeUndefined()
  })

  it('clears the cart while preserving the newly authenticated user when preserveAuth is true', () => {
    const queryClient = seedDirtySessionState()
    useAuthStore.getState().login(
      { accessToken: 'token-user-b' },
      {
        id: 2,
        nombre: 'Bob',
        email: 'bob@example.com',
        roles: ['CLIENT'],
      },
    )

    clearSessionState({ queryClient, preserveAuth: true })

    expect(useAuthStore.getState().accessToken).toBe('token-user-b')
    expect(useAuthStore.getState().user?.id).toBe(2)
    expect(useCartStore.getState().items).toHaveLength(0)
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    expect(useUiStore.getState().sidebarOpen).toBe(false)
    expect(useUiStore.getState().cartDrawerOpen).toBe(false)
    expect(queryClient.getQueryData(['pedidos'])).toBeUndefined()
  })
})
