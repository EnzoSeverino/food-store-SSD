import { Link, useParams } from 'react-router-dom'

import { AddToCartControl } from '@/features/cart'
import { useProduct } from '@/features/products'
import { isItemVisible, navItemForPath } from '@/shared/config/navigation'
import { formatPrice, parsePositiveIntId } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Skeleton } from '@/shared/ui'

export function ProductoDetallePage() {
  const params = useParams<{ id: string }>()
  const parsedId = parsePositiveIntId(params.id)
  const hasValidId = parsedId !== null
  const { data: product, isLoading, isError } = useProduct(parsedId)
  const user = useAuthStore((state) => state.user)
  const isAuthenticated = useAuthStore((state) => Boolean(state.accessToken && state.user))
  const cartNavItem = navItemForPath('/carrito')
  const showAddToCart =
    isAuthenticated &&
    user !== null &&
    cartNavItem !== undefined &&
    isItemVisible(cartNavItem, user.roles)

  if (!hasValidId) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Producto no encontrado</h1>
        <p className="mt-3 text-sm text-slate-600">El producto que buscás no existe o ya no está disponible.</p>
        <div className="mt-6">
          <Link to="/" className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline">
            Volver al catálogo
          </Link>
        </div>
      </section>
    )
  }

  if (isLoading) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-10" aria-label="Cargando producto">
        <Skeleton className="h-6 w-40" />
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-xl" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-10 w-32 rounded-full" />
          </div>
        </div>
      </section>
    )
  }

  if (isError || !product) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Producto no encontrado</h1>
        <p className="mt-3 text-sm text-slate-600">No pudimos mostrar este producto. Puede que no exista o no esté disponible.</p>
        <div className="mt-6">
          <Link to="/" className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline">
            Volver al catálogo
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <Link to="/" className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline">
        ← Volver al catálogo
      </Link>

      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
          <img
            src={product.imagen_url}
            alt={product.nombre}
            className="h-full max-h-[28rem] w-full object-cover"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-3xl font-semibold text-slate-900">{product.nombre}</h1>
            <p className="text-2xl font-semibold text-brand-700">{formatPrice(product.precio_base)}</p>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={[
                'inline-flex rounded-full px-3 py-1 text-xs font-semibold',
                product.disponible && product.hay_stock
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-700',
              ].join(' ')}
            >
              {product.disponible && product.hay_stock ? 'Disponible' : 'No disponible'}
            </span>
            {!product.hay_stock ? (
              <span className="text-sm text-slate-600">Sin stock por el momento.</span>
            ) : null}
          </div>

          <p className="mt-5 text-base leading-7 text-slate-700">{product.descripcion}</p>

          <div className="mt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Categorías</h2>
            {product.categorias.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Sin categorías.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {product.categorias.map((category) => (
                  <span
                    key={category.id}
                    className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                  >
                    {category.nombre}
                    {category.es_principal ? ' · Principal' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">Ingredientes</h2>
            {product.ingredientes.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Sin ingredientes informados.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="Ingredientes del producto">
                {product.ingredientes.map((ingredient) => (
                  <li key={ingredient.id}>
                    <span
                      className={[
                        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium',
                        ingredient.es_alergeno
                          ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                          : 'bg-slate-100 text-slate-700',
                      ].join(' ')}
                    >
                      {ingredient.es_alergeno ? <span aria-hidden="true">⚠</span> : null}
                      {ingredient.nombre}
                      {ingredient.es_alergeno ? <span className="sr-only">(alérgeno)</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {product.ingredientes.some((ingredient) => ingredient.es_alergeno) ? (
              <p className="mt-3 text-sm text-amber-800">
                Los ingredientes marcados son alérgenos.
              </p>
            ) : null}
          </div>

          {showAddToCart ? (
            <div className="mt-8">
              <AddToCartControl product={product} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
