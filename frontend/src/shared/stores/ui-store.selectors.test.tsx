import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

let renders = 0

function SidebarLabel() {
  const sidebarOpen = useUiStore((state) => state.sidebarOpen)
  renders += 1

  return <span>{sidebarOpen ? 'open' : 'closed'}</span>
}

beforeEach(() => {
  resetStores()
  renders = 0
})

describe('uiStore selectors', () => {
  it('does not re-render a component subscribed only to sidebarOpen when a toast is added', () => {
    render(<SidebarLabel />)
    const initialRenders = renders

    act(() => {
      useUiStore.getState().pushToast({ message: 'Aviso' })
    })

    expect(screen.getByText('closed')).toBeInTheDocument()
    expect(renders).toBe(initialRenders)
  })
})
