import { create } from 'zustand'

export type CheckoutStep = 'idle' | 'preference' | 'payment' | 'result'

export type PaymentStatus = 'idle' | 'pending' | 'approved' | 'rejected' | 'error'

export interface PaymentState {
  checkoutStep: CheckoutStep
  pedidoId: number | null
  preferenceId: string | null
  paymentStatus: PaymentStatus
  error: string | null
  startCheckout: (pedidoId: number) => void
  setPreference: (preferenceId: string) => void
  updatePaymentStatus: (status: PaymentStatus) => void
  resetPayment: () => void
}

const initialState = {
  checkoutStep: 'idle' as CheckoutStep,
  pedidoId: null,
  preferenceId: null,
  paymentStatus: 'idle' as PaymentStatus,
  error: null,
}

export const usePaymentStore = create<PaymentState>()((set) => ({
  ...initialState,
  startCheckout: (pedidoId) => {
    set({
      checkoutStep: 'preference',
      pedidoId,
      preferenceId: null,
      paymentStatus: 'idle',
      error: null,
    })
  },
  setPreference: (preferenceId) => {
    set({ preferenceId, checkoutStep: 'payment' })
  },
  updatePaymentStatus: (status) => {
    set({ paymentStatus: status, checkoutStep: 'result' })
  },
  resetPayment: () => {
    set(initialState)
  },
}))
