import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PaymentStep } from './PaymentStep'

describe('PaymentStep', () => {
  it('offers the three payment methods with labels and the selected value', () => {
    render(
      <PaymentStep
        value="MERCADOPAGO"
        onChange={vi.fn()}
        onBack={vi.fn()}
        onContinue={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Forma de pago' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'MercadoPago' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Efectivo' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'Transferencia' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  })

  it('requires a selection before continuing and reports changes', async () => {
    const actor = userEvent.setup()
    const onChange = vi.fn()
    const onContinue = vi.fn()
    const onBack = vi.fn()

    const { rerender } = render(
      <PaymentStep value={null} onChange={onChange} onBack={onBack} onContinue={onContinue} />,
    )
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()

    await actor.click(screen.getByRole('radio', { name: 'Efectivo' }))
    expect(onChange).toHaveBeenCalledWith('EFECTIVO')

    rerender(
      <PaymentStep
        value="EFECTIVO"
        onChange={onChange}
        onBack={onBack}
        onContinue={onContinue}
      />,
    )
    await actor.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(onContinue).toHaveBeenCalledTimes(1)

    await actor.click(screen.getByRole('button', { name: 'Volver' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
