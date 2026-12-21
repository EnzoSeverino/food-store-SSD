import { PAYMENT_METHODS, type FormaPagoCodigo } from '../model/use-checkout'
import { Button } from '@/shared/ui'

export interface PaymentStepProps {
  value: FormaPagoCodigo | null
  onChange: (codigo: FormaPagoCodigo) => void
  onBack: () => void
  onContinue: () => void
}

export function PaymentStep({ value, onChange, onBack, onContinue }: PaymentStepProps) {
  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-900">Forma de pago</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">Elegí una forma de pago</legend>
        <ul className="space-y-3">
          {PAYMENT_METHODS.map((method) => (
            <li key={method.codigo}>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
                <input
                  type="radio"
                  name="forma-pago"
                  value={method.codigo}
                  checked={value === method.codigo}
                  onChange={() => onChange(method.codigo)}
                  className="size-4 border-slate-300 text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                />
                <span className="font-medium text-slate-900">{method.label}</span>
              </label>
            </li>
          ))}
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
