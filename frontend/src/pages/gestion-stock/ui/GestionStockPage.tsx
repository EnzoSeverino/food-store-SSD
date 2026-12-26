import { Button, Input, Skeleton } from '@/shared/ui'

import {
  useGestionStockController,
  type StockMode,
} from '../model/use-gestion-stock-controller'

export function GestionStockPage() {
  const controller = useGestionStockController()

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
            checked={controller.includeDeleted}
            onChange={(e) => controller.toggleIncludeDeleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Incluir eliminados
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {controller.isLoading ? <div className="p-4"><Skeleton className="h-10 w-full" /></div> : null}
        {controller.isError ? <p role="alert" className="p-4 text-sm text-red-700">No se pudieron cargar los productos.</p> : null}
        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <p className="p-4 text-sm text-slate-600">No hay productos.</p>
        ) : null}
        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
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
                {controller.items.map((product) => {
                  const disabled = Boolean(product.deleted_at) || controller.busyRow === product.id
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
                            onClick={() => void controller.handleToggleAvailability(product)}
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
                              value={controller.modeFor(product.id)}
                              onChange={(e) => controller.setMode(product.id, e.target.value as StockMode)}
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
                              value={controller.amountFor(product.id)}
                              onChange={(e) => controller.setAmount(product.id, e.target.value)}
                              disabled={disabled}
                            />
                          </div>
                          <Button
                            size="sm"
                            disabled={disabled}
                            loading={controller.busyRow === product.id}
                            onClick={() => void controller.handleAdjust(product)}
                            aria-label={`Aplicar ajuste de stock para ${product.nombre}`}
                          >
                            Aplicar
                          </Button>
                        </div>
                        {controller.rowError[product.id] ? (
                          <p role="alert" className="mt-2 text-sm text-red-700">{controller.rowError[product.id]}</p>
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
        <span>
          {controller.total === 0
            ? '0 resultados'
            : `Mostrando ${controller.skip + 1}-${Math.min(controller.skip + controller.items.length, controller.total)} de ${controller.total}`}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!controller.canPrev} onClick={controller.goPrev}>Anterior</Button>
          <Button size="sm" variant="secondary" disabled={!controller.canNext} onClick={controller.goNext}>Siguiente</Button>
        </div>
      </div>
    </section>
  )
}
