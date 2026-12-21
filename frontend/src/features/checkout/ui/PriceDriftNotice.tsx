import type { CambioPrecio } from '@/shared/api'
import { formatPrice } from '@/shared/lib'
import { Button } from '@/shared/ui'

export interface PriceDriftNoticeProps {
  cambios: CambioPrecio[]
  onAccept: () => void
  onReturnToCart: () => void
}

export function PriceDriftNotice({ cambios, onAccept, onReturnToCart }: PriceDriftNoticeProps) {
  if (cambios.length === 0) {
    return null
  }

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
      <h3 className="text-sm font-semibold text-sky-900">Cambios de precio</h3>
      <p className="mt-1 text-sm text-sky-800">
        Algunos precios cambiaron desde que agregaste los productos al carrito.
      </p>
      <ul className="mt-3 space-y-2" aria-label="Cambios de precio">
        {cambios.map((cambio) => (
          <li key={cambio.producto_id} className="text-sm text-sky-900">
            <span className="font-medium">{cambio.nombre}</span>:{' '}
            {formatPrice(cambio.precio_carrito)} → {formatPrice(cambio.precio_actual)}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="button" onClick={onAccept}>
          Aceptar nuevos precios
        </Button>
        <Button type="button" variant="secondary" onClick={onReturnToCart}>
          Volver al carrito
        </Button>
      </div>
    </div>
  )
}
