import { AlertTriangle } from 'lucide-react'

import type { ProblemaValidacion } from '@/shared/api'

export interface ValidationProblemsProps {
  problemas: ProblemaValidacion[]
  onRemoveProduct: (productoId: number) => void
}

function problemMessage(problema: ProblemaValidacion): string {
  if (problema.codigo === 'stock_insuficiente') {
    const stock = problema.stock_disponible ?? 0

    if (stock === 0) {
      return 'No hay stock disponible.'
    }

    if (stock === 1) {
      return 'Solo queda 1 unidad disponible.'
    }

    return `Solo quedan ${stock} unidades disponibles.`
  }

  if (problema.codigo === 'no_disponible') {
    return 'Este producto no está disponible.'
  }

  if (problema.codigo === 'eliminado') {
    return 'Este producto ya no está publicado.'
  }

  return 'Este producto ya no existe en el catálogo.'
}

export function ValidationProblems({ problemas, onRemoveProduct }: ValidationProblemsProps) {
  if (problemas.length === 0) {
    return null
  }

  return (
    <div className="rounded-xl border border-warning-200 bg-warning-50 p-4 text-warning-800">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0 text-warning-700" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Problemas con tu pedido</h3>
      </div>
      <ul className="mt-3 space-y-3" aria-label="Problemas de validación">
        {problemas.map((problema) => (
          <li
            key={problema.producto_id}
            className="flex flex-wrap items-start justify-between gap-3 text-sm"
          >
            <div>
              <p className="font-medium text-ink">{problema.nombre ?? 'Producto no encontrado'}</p>
              <p className="mt-0.5 text-warning-800">{problemMessage(problema)}</p>
            </div>
            <button
              type="button"
              onClick={() => onRemoveProduct(problema.producto_id)}
              className="rounded px-2 py-1 text-sm font-medium text-warning-800 underline hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Quitar del carrito
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
