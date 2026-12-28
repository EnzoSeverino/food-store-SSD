import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Skeleton } from '@/shared/ui/skeleton'
import { Toast } from '@/shared/ui/toast'
import { resetStores } from '@/test/reset-stores'

const toast = { id: 'toast-1', message: 'Pedido creado', variant: 'success' as const }

beforeEach(() => {
  resetStores()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Toast', () => {
  it('announces non-error messages politely without moving focus', () => {
    render(<Toast toast={toast} onDismiss={vi.fn()} />)

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Pedido creado')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).not.toHaveFocus()
  })

  it('announces error messages assertively with role="alert"', () => {
    render(
      <Toast
        toast={{ id: 'toast-err', message: 'Error al guardar', variant: 'error' }}
        onDismiss={vi.fn()}
      />,
    )

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Error al guardar')
    expect(alert).toHaveAttribute('aria-live', 'assertive')
  })

  it('calls onDismiss when the timer expires', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(<Toast toast={toast} onDismiss={onDismiss} duration={3_000} />)

    act(() => {
      vi.advanceTimersByTime(2_999)
    })
    expect(onDismiss).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDismiss).toHaveBeenCalledWith('toast-1')
  })

  it('pauses auto-dismiss while hovered and resumes with remaining time', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(<Toast toast={toast} onDismiss={onDismiss} duration={3_000} />)

    const status = screen.getByRole('status')
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    fireEvent.mouseEnter(status)
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(onDismiss).not.toHaveBeenCalled()

    fireEvent.mouseLeave(status)
    act(() => {
      vi.advanceTimersByTime(1_999)
    })
    expect(onDismiss).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDismiss).toHaveBeenCalledWith('toast-1')
  })

  it('pauses auto-dismiss while focused inside', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(<Toast toast={toast} onDismiss={onDismiss} duration={2_000} />)

    const status = screen.getByRole('status')
    const closeButton = screen.getByRole('button', { name: 'Cerrar aviso' })

    fireEvent.focus(closeButton)
    act(() => {
      vi.advanceTimersByTime(4_000)
    })
    expect(onDismiss).not.toHaveBeenCalled()

    fireEvent.blur(status)
    act(() => {
      vi.advanceTimersByTime(2_000)
    })
    expect(onDismiss).toHaveBeenCalledWith('toast-1')
  })

  it('does not fire the timer after unmounting', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    const { unmount } = render(<Toast toast={toast} onDismiss={onDismiss} duration={1_000} />)

    unmount()
    act(() => {
      vi.advanceTimersByTime(5_000)
    })

    expect(onDismiss).not.toHaveBeenCalled()
  })
})

describe('Skeleton', () => {
  it('stays out of the accessibility tree', () => {
    const { container } = render(<Skeleton className="h-4 w-32" />)
    const skeleton = container.firstElementChild

    expect(skeleton).toHaveAttribute('aria-hidden', 'true')
    expect(skeleton).toHaveClass('animate-pulse', 'h-4', 'w-32')
  })
})
