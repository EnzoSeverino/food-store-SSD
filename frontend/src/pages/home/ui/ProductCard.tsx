import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { PublicProductSummary } from '@/features/products'
import { formatPrice } from '@/shared/lib'
import { Badge, Button } from '@/shared/ui'

export interface ProductCardProps {
  product: PublicProductSummary
  canUseCart: boolean
  isAdding: boolean
  onQuickAdd: (product: PublicProductSummary) => void
}

export function ProductCard({ product, canUseCart, isAdding, onQuickAdd }: ProductCardProps) {
  const isAvailable = product.disponible && product.hay_stock

  return (
    <article className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-border bg-surface shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div>
        <Link to={`/productos/${product.id}`} className="block overflow-hidden bg-surface-muted">
          <img
            src={product.imagen_url}
            alt={product.nombre}
            className="h-44 w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
            loading="lazy"
          />
        </Link>
        <div className="flex flex-col gap-2 p-4">
          <Link to={`/productos/${product.id}`} className="hover:underline">
            <h2 className="font-display text-base font-semibold leading-snug text-ink">
              {product.nombre}
            </h2>
          </Link>
          <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
            {product.descripcion}
          </p>
          <div className="pt-1">
            <Badge variant={isAvailable ? 'success' : 'neutral'}>
              {isAvailable ? 'Disponible' : 'No disponible'}
            </Badge>
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-2 px-4 pb-4 pt-2">
        <span className="font-display text-lg font-bold tabular-nums text-ink">
          {formatPrice(product.precio_base)}
        </span>
        {canUseCart && isAvailable ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isAdding}
            aria-label={`Agregar ${product.nombre} al carrito`}
            onClick={() => onQuickAdd(product)}
          >
            <Plus className="size-4" aria-hidden="true" />
            Agregar
          </Button>
        ) : (
          <Link
            to={`/productos/${product.id}`}
            className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Ver detalle
          </Link>
        )}
      </footer>
    </article>
  )
}
