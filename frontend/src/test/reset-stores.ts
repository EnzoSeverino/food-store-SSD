import { resetSessionBootstrapForTests } from '@/app/providers/session-bootstrap'
import { useAuthStore } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { usePaymentStore } from '@/shared/stores/payment-store'
import { useUiStore } from '@/shared/stores/ui-store'

export function resetStores(): void {
  localStorage.clear()
  sessionStorage.clear()
  resetSessionBootstrapForTests()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useCartStore.setState(useCartStore.getInitialState(), true)
  usePaymentStore.setState(usePaymentStore.getInitialState(), true)
  useUiStore.setState(useUiStore.getInitialState(), true)
}
