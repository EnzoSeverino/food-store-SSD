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
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
      <h3 className="text-sm font-semibold text-amber-900">Problemas con tu pedido</h3>
      <ul className="mt-3 space-y-3" aria-label="Problemas de validación">
        {problemas.map((problema) => (
          <li
            key={problema.producto_id}
            className="flex flex-wrap items-start justify-between gap-3 text-sm text-amber-900"
          >
            <div>
              <p className="font-medium">{problema.nombre ?? 'Producto no encontrado'}</p>
              <p className="mt-1">{problemMessage(problema)}</p>
            </div>
            <button
              type="button"
              onClick={() => onRemoveProduct(problema.producto_id)}
              className="rounded px-2 py-1 text-sm font-medium text-amber-900 underline hover:text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Quitar del carrito
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
