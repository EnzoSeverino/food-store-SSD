import type { Address, ValidacionPedidoResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { formatCartExclusions, lineSubtotal, type CartItem } from '@/shared/stores/cart-store'

import { paymentMethodLabel } from '../model/use-checkout'
import { PriceDriftNotice } from './PriceDriftNotice'
import { ValidationProblems } from './ValidationProblems'
import { formatAddressLine } from './AddressStep'
import { Button } from '@/shared/ui'

export interface SummaryStepProps {
  address: Address | null
  formaPago: string
  items: CartItem[]
  notas: string
  onNotasChange: (notas: string) => void
  validation: ValidacionPedidoResponse | null
  isValidating: boolean
  isCreating: boolean
  errorMessage: string | null
  onBack: () => void
  onConfirm: () => void
  onRemoveProduct: (productoId: number) => void
  onAcceptPriceChanges: () => void
  onReturnToCart: () => void
}

export function SummaryStep({
  address,
  formaPago,
  items,
  notas,
  onNotasChange,
  validation,
  isValidating,
  isCreating,
  errorMessage,
  onBack,
  onConfirm,
  onRemoveProduct,
  onAcceptPriceChanges,
  onReturnToCart,
}: SummaryStepProps) {
  const confirmDisabled = !validation?.valido || isValidating || isCreating

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-slate-900">Resumen del pedido</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Dirección de entrega</h3>
          <p className="mt-2 text-sm text-slate-700">
            {address ? formatAddressLine(address) : 'Sin dirección seleccionada'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">Forma de pago</h3>
          <p className="mt-2 text-sm text-slate-700">{paymentMethodLabel(formaPago)}</p>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-slate-800">Productos</h3>
        <ul className="mt-3 space-y-3" aria-label="Productos del pedido">
          {items.map((item) => {
            const exclusiones = item.personalizacion?.exclusiones ?? []
            const exclusionLabels = formatCartExclusions(item.personalizacion)
            const key = `${item.productoId}|${exclusiones.join(',')}|${item.personalizacion?.nota ?? ''}`

            return (
              <li key={key} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{item.producto.nombre}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Cantidad: {item.cantidad} × {formatPrice(item.producto.precio)}
                    </p>
                    {exclusionLabels.length > 0 ? (
                      <p className="mt-1 text-sm text-slate-600">
                        Exclusiones: {exclusionLabels.join(', ')}
                      </p>
                    ) : null}
                    {item.personalizacion?.nota ? (
                      <p className="mt-1 text-sm text-slate-600">
                        Nota: {item.personalizacion.nota}
                      </p>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-slate-900">
                    Subtotal: {formatPrice(lineSubtotal(item))}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div>
        <label htmlFor="checkout-notas" className="text-sm font-semibold text-slate-800">
          Notas del pedido (opcional)
        </label>
        <textarea
          id="checkout-notas"
          value={notas}
          maxLength={500}
          rows={3}
          onChange={(event) => onNotasChange(event.target.value)}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        />
      </div>

      {isValidating ? (
        <p role="status" className="text-sm text-slate-600">
          Validando pedido...
        </p>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage}
        </p>
      ) : null}

      {validation ? (
        <div className="space-y-4">
          <ValidationProblems problemas={validation.problemas} onRemoveProduct={onRemoveProduct} />
          <PriceDriftNotice
            cambios={validation.cambios_precio}
            onAccept={onAcceptPriceChanges}
            onReturnToCart={onReturnToCart}
          />

          <dl className="space-y-1 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatPrice(validation.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Envío</dt>
              <dd>{formatPrice(validation.costo_envio)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
              <dt>Total</dt>
              <dd>{formatPrice(validation.total)}</dd>
            </div>
          </dl>
        </div>
      ) : null}

      <div className="flex justify-between gap-3">
        <Button type="button" variant="secondary" onClick={onBack} disabled={isCreating}>
          Volver
        </Button>
        <Button type="button" onClick={onConfirm} disabled={confirmDisabled} loading={isCreating}>
          Confirmar pedido
        </Button>
      </div>
    </div>
  )
}
