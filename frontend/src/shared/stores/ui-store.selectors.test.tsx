import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

let renders = 0

function ThemeLabel() {
  const theme = useUiStore((state) => state.theme)
  renders += 1

  return <span>{theme}</span>
}

beforeEach(() => {
  resetStores()
  renders = 0
})

describe('uiStore selectors', () => {
  it('does not re-render a component subscribed only to theme when a toast is added', () => {
    render(<ThemeLabel />)
    const initialRenders = renders

    act(() => {
      useUiStore.getState().pushToast({ message: 'Aviso' })
    })

    expect(screen.getByText('light')).toBeInTheDocument()
    expect(renders).toBe(initialRenders)
  })
})
