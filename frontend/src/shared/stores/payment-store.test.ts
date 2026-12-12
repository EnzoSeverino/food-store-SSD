import { beforeEach, describe, expect, it, vi } from 'vitest'

import { usePaymentStore } from '@/shared/stores/payment-store'

const initialState = usePaymentStore.getInitialState()

beforeEach(() => {
  localStorage.clear()
  usePaymentStore.setState(initialState, true)
})

describe('paymentStore', () => {
  it('starts the checkout for a pedido and resets the preference', () => {
    usePaymentStore.getState().setPreference('pref-1')

    usePaymentStore.getState().startCheckout(42)

    const state = usePaymentStore.getState()
    expect(state.pedidoId).toBe(42)
    expect(state.checkoutStep).toBe('preference')
    expect(state.preferenceId).toBeNull()
    expect(state.paymentStatus).toBe('idle')
  })

  it('advances to payment when a preference is set', () => {
    usePaymentStore.getState().startCheckout(42)

    usePaymentStore.getState().setPreference('pref-1')

    expect(usePaymentStore.getState().preferenceId).toBe('pref-1')
    expect(usePaymentStore.getState().checkoutStep).toBe('payment')
  })

  it('records the payment status and moves to the result step', () => {
    usePaymentStore.getState().updatePaymentStatus('approved')

    expect(usePaymentStore.getState().paymentStatus).toBe('approved')
    expect(usePaymentStore.getState().checkoutStep).toBe('result')
  })

  it('resetPayment returns every field to the initial value', () => {
    usePaymentStore.getState().startCheckout(42)
    usePaymentStore.getState().setPreference('pref-1')
    usePaymentStore.getState().updatePaymentStatus('rejected')

    usePaymentStore.getState().resetPayment()

    const state = usePaymentStore.getState()
    expect(state.checkoutStep).toBe('idle')
    expect(state.pedidoId).toBeNull()
    expect(state.preferenceId).toBeNull()
    expect(state.paymentStatus).toBe('idle')
    expect(state.error).toBeNull()
  })

  it('writes nothing to localStorage', () => {
    usePaymentStore.getState().startCheckout(42)
    usePaymentStore.getState().setPreference('pref-1')
    usePaymentStore.getState().updatePaymentStatus('pending')

    expect(localStorage.length).toBe(0)
  })

  it('starts from the initial state after a reload', async () => {
    usePaymentStore.getState().startCheckout(42)
    usePaymentStore.getState().setPreference('pref-1')
    vi.resetModules()

    const { usePaymentStore: reloaded } = await import('@/shared/stores/payment-store')

    expect(reloaded.getState().checkoutStep).toBe('idle')
    expect(reloaded.getState().preferenceId).toBeNull()
  })
})
