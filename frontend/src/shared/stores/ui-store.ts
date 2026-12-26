import { create } from 'zustand'

import type { ToastMessage, ToastVariant } from '@/shared/ui/toast'

export interface PushToastInput {
  message: string
  variant?: ToastVariant
}

export interface UiState {
  sidebarOpen: boolean
  cartDrawerOpen: boolean
  toasts: ToastMessage[]
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  openCartDrawer: () => void
  closeCartDrawer: () => void
  pushToast: (input: PushToastInput) => void
  dismissToast: (id: string) => void
}

export const LEGACY_UI_STORAGE_KEY = 'food-store-ui'
export const MAX_TOASTS = 3

export function purgeLegacyUiStorage(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LEGACY_UI_STORAGE_KEY)
    }
  } catch {
    // Ignore storage access errors (private browsing, restricted environments).
  }
}

purgeLegacyUiStorage()

let toastCounter = 0

function nextToastId(): string {
  toastCounter += 1

  return `toast-${Date.now()}-${toastCounter}`
}

export const useUiStore = create<UiState>()((set, get) => ({
  sidebarOpen: false,
  cartDrawerOpen: false,
  toasts: [],
  setSidebarOpen: (sidebarOpen) => {
    set({ sidebarOpen })
  },
  toggleSidebar: () => {
    set({ sidebarOpen: !get().sidebarOpen })
  },
  openCartDrawer: () => {
    set({ cartDrawerOpen: true })
  },
  closeCartDrawer: () => {
    set({ cartDrawerOpen: false })
  },
  pushToast: ({ message, variant = 'info' }) => {
    const toast: ToastMessage = { id: nextToastId(), message, variant }

    set({ toasts: [...get().toasts, toast].slice(-MAX_TOASTS) })
  },
  dismissToast: (id) => {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) })
  },
}))
