import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Modal } from '@/shared/ui/modal'

function Harness() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div>
      <button type="button" onClick={() => setIsOpen(true)}>
        Abrir
      </button>
      <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} title="Confirmar pedido">
        <button type="button">Uno</button>
        <button type="button">Dos</button>
      </Modal>
    </div>
  )
}

function dialog() {
  return screen.getByRole('dialog', { name: 'Confirmar pedido' })
}

describe('Modal', () => {
  it('is not rendered while closed', () => {
    render(<Harness />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('moves the initial focus into the dialog and locks body scroll', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    expect(dialog()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('cycles forward with Tab inside the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    await user.tab()
    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus()
  })

  it('cycles backwards with Shift+Tab inside the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    await user.tab({ shift: true })

    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus()
  })

  it('closes once on Escape and restores the focus and the scroll', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Abrir' })
    await user.click(trigger)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
  })

  it('closes on a backdrop click but not on a click inside the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    await user.click(screen.getByRole('button', { name: 'Uno' }))
    expect(dialog()).toBeInTheDocument()

    const backdrop = document.querySelector('[data-modal-backdrop]')
    expect(backdrop).not.toBeNull()

    await user.click(backdrop as HTMLElement)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not call onClose on an internal click', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal isOpen onClose={onClose} title="Solo lectura">
        <button type="button">Dentro</button>
      </Modal>,
    )

    await user.click(screen.getByRole('button', { name: 'Dentro' }))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('calls onClose exactly once when Escape is pressed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal isOpen onClose={onClose} title="Contar cierres">
        <button type="button">Dentro</button>
      </Modal>,
    )

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('constrains height with scroll and supports size="lg"', () => {
    const { rerender } = render(
      <Modal isOpen onClose={vi.fn()} title="Modal largo">
        <p>Contenido</p>
      </Modal>,
    )

    const defaultDialog = screen.getByRole('dialog', { name: 'Modal largo' })
    expect(defaultDialog.className).toContain('max-h-[90vh]')
    expect(defaultDialog.className).toContain('overflow-y-auto')
    expect(defaultDialog.className).toContain('max-w-md')

    rerender(
      <Modal isOpen onClose={vi.fn()} title="Modal largo" size="lg">
        <p>Contenido</p>
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Modal largo' }).className).toContain('max-w-2xl')
  })
})
