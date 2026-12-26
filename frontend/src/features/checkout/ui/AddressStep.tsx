import { MapPin } from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'

import type { Address } from '@/shared/api'
import { cn, formatAddress } from '@/shared/lib'
import { Alert, Badge, Button, EmptyState, Skeleton, buttonVariants } from '@/shared/ui'

export { formatAddress as formatAddressLine }

export interface AddressStepProps {
  addresses: readonly Address[]
  isLoading?: boolean
  isError?: boolean
  selectedId: number | null
  onSelect: (direccionId: number) => void
  onContinue: () => void
}

export function AddressStep({
  addresses,
  isLoading = false,
  isError = false,
  selectedId,
  onSelect,
  onContinue,
}: AddressStepProps) {
  useEffect(() => {
    if (addresses.length === 0) {
      return
    }

    if (selectedId !== null && addresses.some((address) => address.id === selectedId)) {
      return
    }

    const preferred = addresses.find((address) => address.es_principal) ?? addresses[0]
    onSelect(preferred.id)
  }, [addresses, selectedId, onSelect])

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-ink">Dirección de entrega</h2>
        <p className="text-sm text-ink-muted">Cargando direcciones...</p>
        <div className="space-y-3">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-ink">Dirección de entrega</h2>
        <Alert variant="error">
          No se pudieron cargar las direcciones. Intentá de nuevo más tarde.
        </Alert>
      </div>
    )
  }

  if (addresses.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-ink">Dirección de entrega</h2>
        <EmptyState
          icon={<MapPin className="size-8" />}
          title="No tenés direcciones guardadas."
          description="Agregá una dirección para continuar con tu pedido."
          action={
            <Link to="/direcciones" className={buttonVariants('primary', 'sm')}>
              Ir a mis direcciones
            </Link>
          }
        />
      </div>
    )
  }

  const selectedValid =
    selectedId !== null && addresses.some((address) => address.id === selectedId)

  return (
    <div>
      <h2 className="font-display text-lg font-semibold text-ink">Dirección de entrega</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">Elegí una dirección de entrega</legend>
        <ul className="space-y-3">
          {addresses.map((address) => {
            const isSelected = selectedId === address.id
            return (
              <li key={address.id}>
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition-colors',
                    isSelected
                      ? 'border-brand-600 bg-brand-50/40'
                      : 'border-border bg-surface hover:border-border-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="direccion-entrega"
                    value={address.id}
                    checked={isSelected}
                    onChange={() => onSelect(address.id)}
                    className="mt-1 size-4 border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  />
                  <div
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-warm text-brand-700"
                  >
                    <MapPin className="size-4" aria-hidden="true" />
                  </div>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{formatAddress(address)}</span>
                    {address.es_principal ? (
                      <Badge variant="success" className="mt-1.5">
                        Predeterminada
                      </Badge>
                    ) : null}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <div className="mt-6 flex justify-end">
        <Button type="button" disabled={!selectedValid} onClick={onContinue}>
          Continuar
        </Button>
      </div>
    </div>
  )
}
