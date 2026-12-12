import { useEffect } from 'react'

import { useUiStore } from '@/shared/stores/ui-store'

export function ThemeSync() {
  const theme = useUiStore((state) => state.theme)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  return null
}
