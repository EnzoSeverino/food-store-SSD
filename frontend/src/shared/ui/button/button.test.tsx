import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Button } from '@/shared/ui/button'

describe('Button', () => {
  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>Guardar</Button>)

    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveAttribute('type', 'button')
  })

  it('runs the action once when Enter is pressed', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Guardar</Button>)
    screen.getByRole('button', { name: 'Guardar' }).focus()

    await user.keyboard('{Enter}')

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('runs the action once when Space is pressed', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Guardar</Button>)
    screen.getByRole('button', { name: 'Guardar' }).focus()

    await user.keyboard(' ')

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('disables itself and exposes aria-busy while loading', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Enviar
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Enviar' })

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')

    await user.click(button)

    expect(onClick).not.toHaveBeenCalled()
  })

  it('lets a consumer class override a component class', () => {
    render(<Button className="bg-slate-100">Personalizado</Button>)

    const classes = screen.getByRole('button', { name: 'Personalizado' }).className
    expect(classes).toContain('bg-slate-100')
    expect(classes).not.toContain('bg-brand-600')
  })

  it('forwards the ref to the native button', () => {
    const ref = createRef<HTMLButtonElement>()
    render(<Button ref={ref}>Con ref</Button>)

    expect(ref.current).toBeInstanceOf(HTMLButtonElement)
  })
})
