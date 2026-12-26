import {
  Banknote,
  Clock,
  CreditCard,
  Landmark,
  Lock,
  MapPin,
  UtensilsCrossed,
} from 'lucide-react'

import type { Address, ValidacionPedidoResponse } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { formatCartExclusions, lineSubtotal, type CartItem } from '@/shared/stores/cart-store'
import { Alert, Button, Card, Textarea } from '@/shared/ui'

import { paymentMethodLabel } from '../model/use-checkout'
import { formatAddressLine } from './AddressStep'
import { PriceDriftNotice } from './PriceDriftNotice'
import { ValidationProblems } from './ValidationProblems'

export interface SummaryStepProps {
  address: Address | null
  formaPago: string
  horarioAtencion?: string | null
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

function PaymentIcon({ formaPago }: { formaPago: string }) {
  if (formaPago === 'EFECTIVO') {
    return <Banknote className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
  }
  if (formaPago === 'TRANSFERENCIA') {
    return <Landmark className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
  }
  return <CreditCard className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
}

export function SummaryStep({
  address,
  formaPago,
  horarioAtencion,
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
  const normalizedHorario = horarioAtencion?.trim() || null

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      {/* Columna izquierda: Productos, notas y alertas */}
      <div className="space-y-5 lg:col-span-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-ink">Resumen del pedido</h2>
          <span className="text-sm tabular-nums text-ink-muted">
            {items.reduce((sum, item) => sum + item.cantidad, 0)} ítems
          </span>
        </div>

        <div>
          <h3 className="sr-only">Productos</h3>
          <ul className="space-y-3" aria-label="Productos del pedido">
            {items.map((item) => {
              const exclusiones = item.personalizacion?.exclusiones ?? []
              const exclusionLabels = formatCartExclusions(item.personalizacion)
              const key = `${item.productoId}|${exclusiones.join(',')}|${item.personalizacion?.nota ?? ''}`

              return (
                <li
                  key={key}
                  className="rounded-xl border border-border bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-start gap-4">
                    {item.producto.imagenUrl ? (
                      <img
                        src={item.producto.imagenUrl}
                        alt={item.producto.nombre}
                        className="h-14 w-16 shrink-0 rounded-lg border border-border bg-surface-muted object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-14 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-ink-subtle"
                      >
                        <UtensilsCrossed className="size-4" aria-hidden="true" />
                      </div>
                    )}

                    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display font-semibold text-ink">
                          {item.producto.nombre}
                        </p>
                        <p className="mt-0.5 text-sm tabular-nums text-ink-muted">
                          Cantidad: {item.cantidad} × {formatPrice(item.producto.precio)}
                        </p>
                        {exclusionLabels.length > 0 ? (
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Exclusiones: {exclusionLabels.join(', ')}
                          </p>
                        ) : null}
                        {item.personalizacion?.nota ? (
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Nota: {item.personalizacion.nota}
                          </p>
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold tabular-nums text-ink">
                        Subtotal: {formatPrice(lineSubtotal(item))}
                      </p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <Card padding="sm">
          <Textarea
            id="checkout-notas"
            label="Notas del pedido (opcional)"
            value={notas}
            maxLength={500}
            rows={3}
            placeholder="Ej.: Sin aderezo en las papas, tocar timbre 4B..."
            onChange={(event) => onNotasChange(event.target.value)}
          />
        </Card>

        {isValidating ? (
          <p role="status" className="text-sm text-ink-muted">
            Validando pedido...
          </p>
        ) : null}

        {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

        {validation ? (
          <div className="space-y-4">
            <ValidationProblems
              problemas={validation.problemas}
              onRemoveProduct={onRemoveProduct}
            />
            <PriceDriftNotice
              cambios={validation.cambios_precio}
              onAccept={onAcceptPriceChanges}
              onReturnToCart={onReturnToCart}
            />
          </div>
        ) : null}
      </div>

      {/* Columna derecha: Dirección, pago, horario real, costos y acciones */}
      <aside className="lg:col-span-4">
        <Card padding="lg" className="sticky top-24 space-y-5">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Dirección de entrega</h3>
            <div className="flex items-start gap-3 rounded-lg border border-border bg-surface-warm/60 p-3">
              <div
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface text-brand-700"
              >
                <MapPin className="size-4" aria-hidden="true" />
              </div>
              <p className="text-sm text-ink">
                {address ? formatAddressLine(address) : 'Sin dirección seleccionada'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Forma de pago</h3>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-ink">
              <PaymentIcon formaPago={formaPago} />
              <span>{paymentMethodLabel(formaPago)}</span>
            </div>
          </div>

          {normalizedHorario ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">Horario de atención</h3>
              <div className="flex items-center gap-2 rounded-lg bg-surface-warm px-3.5 py-2.5 text-sm font-medium text-ink">
                <Clock className="size-4 shrink-0 text-brand-700" aria-hidden="true" />
                <span>{normalizedHorario}</span>
              </div>
            </div>
          ) : null}

          {validation ? (
            <dl className="space-y-2 border-t border-border pt-4 text-sm text-ink-muted">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd className="tabular-nums text-ink">{formatPrice(validation.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Envío</dt>
                <dd className="tabular-nums text-ink">{formatPrice(validation.costo_envio)}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-display text-base font-bold text-ink">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatPrice(validation.total)}</dd>
              </div>
            </dl>
          ) : null}

          <div className="flex flex-col gap-2.5">
            <Button
              type="button"
              className="w-full"
              onClick={onConfirm}
              disabled={confirmDisabled}
              loading={isCreating}
            >
              Confirmar pedido
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={onBack}
              disabled={isCreating}
            >
              Volver
            </Button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs text-ink-subtle">
            <Lock className="size-3.5" aria-hidden="true" />
            <span>Transacción segura</span>
          </div>
        </Card>
      </aside>
    </div>
  )
}
