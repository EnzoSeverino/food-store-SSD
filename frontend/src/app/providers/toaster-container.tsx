import { useUiStore } from '@/shared/stores/ui-store'
import { Toaster } from '@/shared/ui/toast'

export function ToasterContainer() {
  const toasts = useUiStore((state) => state.toasts)
  const dismissToast = useUiStore((state) => state.dismissToast)

  return <Toaster toasts={toasts} onDismiss={dismissToast} />
}
