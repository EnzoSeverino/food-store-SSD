import { useState } from 'react'

import {
  mapProductError,
  useManagementProducts,
  useUpdateProductAvailability,
  useUpdateProductStock,
} from '@/features/products'
import type { ManagementProductSummary } from '@/features/products'
import { Button, Input, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 10

type StockMode = 'incremento' | 'absoluto'

export function GestionStockPage() {
  const [skip, setSkip] = useState(0)
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  const [modes, setModes] = useState<Record<number, StockMode>>({})
  const [rowError, setRowError] = useState<Record<number, string | null>>({})
  const [busyRow, setBusyRow] = useState<number | null>(null)

  const { data, isLoading, isError } = useManagementProducts({
    skip,
    limit: PAGE_SIZE,
    incluir_eliminados: includeDeleted,
  })
  const stockMutation = useUpdateProductStock()
  const availabilityMutation = useUpdateProductAvailability()

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total

  function amountFor(id: number): string {
    return amounts[id] ?? ''
  }

  function modeFor(id: number): StockMode {
    return modes[id] ?? 'incremento'
  }

  function setAmount(id: number, value: string) {
    setAmounts((current) => ({ ...current, [id]: value }))
  }

  function setMode(id: number, value: StockMode) {
    setModes((current) => ({ ...current, [id]: value }))
  }

  async function handleAdjust(product: ManagementProductSummary) {
    const raw = amountFor(product.id).trim()
    const cantidad = Number(raw)
    if (raw === '' || !Number.isInteger(cantidad)) {
      setRowError((current) => ({ ...current, [product.id]: 'Ingresá una cantidad entera.' }))
      return
    }

    setBusyRow(product.id)
    setRowError((current) => ({ ...current, [product.id]: null }))
    try {
      await stockMutation.mutateAsync({
        id: product.id,
        payload: { cantidad, operacion: modeFor(product.id) },
      })
      setAmount(product.id, '')
    } catch (err) {
      const mapped = mapProductError(err)
      setRowError((current) => ({ ...current, [product.id]: mapped.form ?? mapped.field ?? 'No se pudo actualizar el stock.' }))
    } finally {
      setBusyRow(null)
    }
  }

  async function handleToggleAvailability(product: ManagementProductSummary) {
    setBusyRow(product.id)
    setRowError((current) => ({ ...current, [product.id]: null }))
    try {
      await availabilityMutation.mutateAsync({ id: product.id, disponible: !product.disponible })
    } catch (err) {
      const mapped = mapProductError(err)
      setRowError((current) => ({ ...current, [product.id]: mapped.form ?? mapped.field ?? 'No se pudo actualizar la disponibilidad.' }))
    } finally {
      setBusyRow(null)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Stock</h1>
        <p className="mt-2 text-sm text-slate-600">Ajustá el stock y la disponibilidad de los productos.</p>
      </div>

      <div className="mt-6">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeDeleted}
            onChange={(e) => {
              setIncludeDeleted(e.target.checked)
              setSkip(0)
            }}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Incluir eliminados
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {isLoading ? <div className="p-4"><Skeleton className="h-10 w-full" /></div> : null}
        {isError ? <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los productos.</p> : null}
        {!isLoading && !isError && items.length === 0 ? <p className="p-4 text-sm text-slate-600">No hay productos.</p> : null}
        {!isLoading && !isError && items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Disponibilidad</th>
                  <th className="px-4 py-3 font-medium">Ajuste</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((product) => {
                  const disabled = Boolean(product.deleted_at) || busyRow === product.id
                  return (
                    <tr key={product.id} className={product.deleted_at ? 'bg-slate-50 text-slate-500' : ''}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{product.nombre}</div>
                        {product.deleted_at ? <div className="text-xs text-red-700">Eliminado</div> : null}
                      </td>
                      <td className="px-4 py-3 font-medium">{product.stock_cantidad}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${product.disponible ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                            {product.disponible ? 'Disponible' : 'No disponible'}
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={disabled}
                            onClick={() => void handleToggleAvailability(product)}
                            aria-label={`Cambiar disponibilidad de ${product.nombre}`}
                          >
                            {product.disponible ? 'Deshabilitar' : 'Habilitar'}
                          </Button>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="flex flex-col gap-1 text-xs text-slate-600">
                            Modo
                            <select
                              value={modeFor(product.id)}
                              onChange={(e) => setMode(product.id, e.target.value as StockMode)}
                              disabled={disabled}
                              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
                              aria-label={`Modo de ajuste para ${product.nombre}`}
                            >
                              <option value="incremento">Incremento</option>
                              <option value="absoluto">Absoluto</option>
                            </select>
                          </label>
                          <div className="w-28">
                            <Input
                              label="Cantidad"
                              name={`cantidad-${product.id}`}
                              type="number"
                              step="1"
                              value={amountFor(product.id)}
                              onChange={(e) => setAmount(product.id, e.target.value)}
                              disabled={disabled}
                            />
                          </div>
                          <Button
                            size="sm"
                            disabled={disabled}
                            loading={busyRow === product.id && stockMutation.isPending}
                            onClick={() => void handleAdjust(product)}
                            aria-label={`Aplicar ajuste de stock para ${product.nombre}`}
                          >
                            Aplicar
                          </Button>
                        </div>
                        {rowError[product.id] ? (
                          <p role="alert" className="mt-2 text-sm text-red-700">{rowError[product.id]}</p>
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>{total === 0 ? '0 resultados' : `Mostrando ${skip + 1}-${Math.min(skip + items.length, total)} de ${total}`}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!canPrev} onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}>Anterior</Button>
          <Button size="sm" variant="secondary" disabled={!canNext} onClick={() => setSkip(skip + PAGE_SIZE)}>Siguiente</Button>
        </div>
      </div>
    </section>
  )
}
