import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Drawer } from './drawer'
import { Modal } from './modal'
import { Toast } from './toast'

describe('UI animations and reduced motion', () => {
  it('defines prefers-reduced-motion safeguard and animation utilities in index.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/styles/index.css'), 'utf8')
    expect(css).toContain('scrollbar-gutter: stable')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('.animate-fade-in')
    expect(css).toContain('.animate-view-in')
    expect(css).toContain('.animate-modal-in')
    expect(css).toContain('.animate-drawer-right')
    expect(css).toContain('.animate-drawer-left')
    expect(css).toContain('.animate-toast-in')
    expect(css).toContain('.animate-popover-in')
  })

  it('applies animation classes to Modal, Drawer, and Toast', () => {
    render(
      <>
        <Modal isOpen onClose={vi.fn()} title="Modal animado">
          <p>Contenido</p>
        </Modal>
        <Drawer isOpen onClose={vi.fn()} title="Drawer animado" side="right">
          <p>Lateral</p>
        </Drawer>
        <Toast toast={{ id: 't1', message: 'Guardado', variant: 'success' }} onDismiss={vi.fn()} />
      </>,
    )

    expect(screen.getByRole('dialog', { name: 'Modal animado' })).toHaveClass('animate-modal-in')
    expect(screen.getByRole('dialog', { name: 'Drawer animado' })).toHaveClass(
      'animate-drawer-right',
    )
    expect(screen.getByRole('status')).toHaveClass('animate-toast-in')
  })
})
