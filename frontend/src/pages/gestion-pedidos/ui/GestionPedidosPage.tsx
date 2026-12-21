import { useState, type FormEvent } from 'react'

import {
  ESTADO_LABELS,
  OrderHistoryTimeline,
  OrderStateActions,
  currentStateFromHistory,
  useOrderHistory,
} from '@/features/order-fsm'
import { errorMessageFor, toApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Button, Input, Skeleton } from '@/shared/ui'

const INVALID_ORDER_NUMBER = 'Ingresá un número de pedido válido.'

export function GestionPedidosPage() {
  const user = useAuthStore((state) => state.user)
  const roles = user?.roles ?? []
  const [inputValue, setInputValue] = useState('')
  const [pedidoId, setPedidoId] = useState<number | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const { data, isLoading, isError, error } = useOrderHistory(pedidoId)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = inputValue.trim()
    const parsed = Number(trimmed)

    if (!/^\d+$/.test(trimmed) || !Number.isInteger(parsed) || parsed <= 0) {
      setLookupError(INVALID_ORDER_NUMBER)
      return
    }

    setLookupError(null)
    setPedidoId(parsed)
  }

  const history = data ?? []
  const estadoActual = pedidoId !== null && data ? currentStateFromHistory(data) : null

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Panel de Pedidos</h1>
        <p className="mt-2 text-sm text-slate-600">
          Buscá un pedido por número para operar su estado y revisar su historial.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-wrap items-end gap-3" noValidate>
        <div className="w-56">
          <Input
            label="Número de pedido"
            name="pedidoId"
            inputMode="numeric"
            value={inputValue}
            onChange={(event) => {
              setInputValue(event.target.value)
              if (lookupError) {
                setLookupError(null)
              }
            }}
            error={lookupError ?? undefined}
            placeholder="Ej: 15"
          />
        </div>
        <Button type="submit">Buscar</Button>
      </form>

      {pedidoId !== null ? (
        <div className="mt-8 space-y-6">
          {isLoading ? (
            <div aria-busy="true" className="space-y-3">
              <p role="status" className="text-sm text-slate-600">
                Cargando pedido...
              </p>
              <Skeleton className="h-12 w-48" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : null}

          {!isLoading && isError ? (
            <p role="alert" className="text-sm text-red-700">
              {errorMessageFor(toApiError(error)).message}
            </p>
          ) : null}

          {!isLoading && !isError && data && estadoActual ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-slate-900">Pedido #{pedidoId}</h2>
                <span className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
                  {ESTADO_LABELS[estadoActual]}
                </span>
              </div>

              <OrderStateActions
                pedidoId={pedidoId}
                estadoActual={estadoActual}
                roles={roles}
              />

              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-800">Historial de estados</h3>
                <OrderHistoryTimeline history={history} />
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
