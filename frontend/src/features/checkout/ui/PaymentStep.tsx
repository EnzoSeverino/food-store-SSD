import { Banknote, CreditCard, Wallet } from 'lucide-react'

import { cn } from '@/shared/lib'
import { Button } from '@/shared/ui'

import { PAYMENT_METHODS, type FormaPagoCodigo } from '../model/use-checkout'

export interface PaymentStepProps {
  value: FormaPagoCodigo | null
  onChange: (codigo: FormaPagoCodigo) => void
  onBack: () => void
  onContinue: () => void
}

function PaymentIcon({ codigo }: { codigo: FormaPagoCodigo }) {
  if (codigo === 'EFECTIVO') {
    return <Banknote className="size-4" aria-hidden="true" />
  }
  if (codigo === 'MERCADOPAGO') {
    return <Wallet className="size-4" aria-hidden="true" />
  }
  return <CreditCard className="size-4" aria-hidden="true" />
}

export function PaymentStep({ value, onChange, onBack, onContinue }: PaymentStepProps) {
  return (
    <div>
      <h2 className="font-display text-lg font-semibold text-ink">Forma de pago</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">Elegí una forma de pago</legend>
        <ul className="space-y-3">
          {PAYMENT_METHODS.map((method) => {
            const isSelected = value === method.codigo
            return (
              <li key={method.codigo}>
                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm transition-colors',
                    isSelected
                      ? 'border-brand-600 bg-brand-50/40'
                      : 'border-border bg-surface hover:border-border-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="forma-pago"
                    value={method.codigo}
                    checked={isSelected}
                    onChange={() => onChange(method.codigo)}
                    className="size-4 border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <div
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-warm text-brand-700"
                  >
                    <PaymentIcon codigo={method.codigo} />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-medium text-ink">{method.label}</span>
                    <span className="text-xs text-ink-muted">{method.description}</span>
                  </div>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <div className="mt-6 flex justify-between gap-3">
        <Button type="button" variant="secondary" onClick={onBack}>
          Volver
        </Button>
        <Button type="button" disabled={!value} onClick={onContinue}>
          Continuar
        </Button>
      </div>
    </div>
  )
}
