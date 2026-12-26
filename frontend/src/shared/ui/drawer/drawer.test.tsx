import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { Drawer } from './drawer'

function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir panel
      </button>
      <Drawer
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Panel lateral"
        closeLabel="Cerrar panel"
      >
        <button type="button">Acción interna</button>
      </Drawer>
    </div>
  )
}

describe('Drawer', () => {
  it('traps focus, locks scroll, closes on Escape and restores focus', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const trigger = screen.getByRole('button', { name: 'Abrir panel' })
    await user.click(trigger)

    expect(screen.getByRole('dialog', { name: 'Panel lateral' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')
    const closeBtn = screen.getByRole('button', { name: 'Cerrar panel' })
    expect(closeBtn).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Acción interna' })).toHaveFocus()

    await user.tab()
    expect(closeBtn).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
    expect(trigger).toHaveFocus()
  })
})
