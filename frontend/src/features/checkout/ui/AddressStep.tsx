import { useEffect } from 'react'
import { Link } from 'react-router-dom'

import { useAddresses } from '@/features/addresses'
import type { Address } from '@/shared/api'
import { Button } from '@/shared/ui'

export interface AddressStepProps {
  selectedId: number | null
  onSelect: (direccionId: number) => void
  onContinue: () => void
}

export function formatAddressLine(address: Address): string {
  const extra = address.piso_departamento ? `, ${address.piso_departamento}` : ''

  return `${address.calle} ${address.numero}${extra}, ${address.ciudad} (${address.codigo_postal})`
}

export function AddressStep({ selectedId, onSelect, onContinue }: AddressStepProps) {
  const { data, isLoading, isError } = useAddresses()
  const addresses = data ?? []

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
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Dirección de entrega</h2>
        <p className="mt-3 text-sm text-slate-600">Cargando direcciones...</p>
      </div>
    )
  }

  if (isError) {
    return (
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Dirección de entrega</h2>
        <p role="alert" className="mt-3 text-sm text-red-700">
          No se pudieron cargar las direcciones. Intentá de nuevo más tarde.
        </p>
      </div>
    )
  }

  if (addresses.length === 0) {
    return (
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Dirección de entrega</h2>
        <p className="mt-3 text-sm text-slate-700">No tenés direcciones guardadas.</p>
        <Link
          to="/direcciones"
          className="mt-3 inline-block text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
        >
          Ir a mis direcciones
        </Link>
      </div>
    )
  }

  const selectedValid = selectedId !== null && addresses.some((address) => address.id === selectedId)

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-900">Dirección de entrega</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">Elegí una dirección de entrega</legend>
        <ul className="space-y-3">
          {addresses.map((address) => (
            <li key={address.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
                <input
                  type="radio"
                  name="direccion-entrega"
                  value={address.id}
                  checked={selectedId === address.id}
                  onChange={() => onSelect(address.id)}
                  className="mt-0.5 size-4 border-slate-300 text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                />
                <span>
                  <span className="block font-medium text-slate-900">
                    {formatAddressLine(address)}
                  </span>
                  {address.es_principal ? (
                    <span className="mt-1 inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                      Predeterminada
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          ))}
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
