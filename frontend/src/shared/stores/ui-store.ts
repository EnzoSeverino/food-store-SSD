import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { ToastMessage, ToastVariant } from '@/shared/ui/toast'

export type Theme = 'light' | 'dark'

export interface PushToastInput {
  message: string
  variant?: ToastVariant
}

export interface UiState {
  theme: Theme
  sidebarOpen: boolean
  cartDrawerOpen: boolean
  toasts: ToastMessage[]
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  openCartDrawer: () => void
  closeCartDrawer: () => void
  pushToast: (input: PushToastInput) => void
  dismissToast: (id: string) => void
}

export const UI_STORAGE_KEY = 'food-store-ui'
export const MAX_TOASTS = 3

let toastCounter = 0

function nextToastId(): string {
  toastCounter += 1

  return `toast-${Date.now()}-${toastCounter}`
}

export function systemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light'
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      theme: systemTheme(),
      sidebarOpen: false,
      cartDrawerOpen: false,
      toasts: [],
      setTheme: (theme) => {
        set({ theme })
      },
      toggleTheme: () => {
        set({ theme: get().theme === 'dark' ? 'light' : 'dark' })
      },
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
    }),
    {
      name: UI_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ theme: state.theme }),
    },
  ),
)
