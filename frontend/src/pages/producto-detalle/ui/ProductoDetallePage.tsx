import { AlertTriangle, ArrowLeft, PackageX } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { AddToCartControl } from '@/features/cart'
import { useProduct } from '@/features/products'
import { isItemVisible, navItemForPath } from '@/shared/config/navigation'
import { formatPrice, parsePositiveIntId } from '@/shared/lib'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Badge, Card, PageContainer, Skeleton } from '@/shared/ui'

function ProductNotFound({ description }: { description: string }) {
  return (
    <PageContainer size="md">
      <Card padding="lg" className="flex flex-col items-center gap-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-surface-muted text-ink-subtle">
          <PackageX className="size-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-ink">Producto no encontrado</h1>
          <p className="text-sm text-ink-muted">{description}</p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver al catálogo
        </Link>
      </Card>
    </PageContainer>
  )
}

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
      <ProductNotFound description="El producto que buscás no existe o ya no está disponible." />
    )
  }

  if (isLoading) {
    return (
      <PageContainer size="lg" aria-label="Cargando producto">
        <Skeleton className="h-5 w-36" />
        <div className="mt-6 grid gap-8 md:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-10 w-36 rounded-lg" />
          </div>
        </div>
      </PageContainer>
    )
  }

  if (isError || !product) {
    return (
      <ProductNotFound description="No pudimos mostrar este producto. Puede que no exista o no esté disponible." />
    )
  }

  const isAvailable = product.disponible && product.hay_stock
  const hasAllergens = product.ingredientes.some((ingredient) => ingredient.es_alergeno)

  return (
    <PageContainer size="lg">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Volver al catálogo
      </Link>

      <div className="mt-6 grid gap-8 md:grid-cols-2 md:items-start">
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted shadow-xs">
          <img
            src={product.imagen_url}
            alt={product.nombre}
            className="h-full max-h-[28rem] w-full object-cover"
          />
        </div>

        <div className="flex flex-col gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
                {product.nombre}
              </h1>
              <p className="font-display text-2xl font-bold tabular-nums text-brand-600">
                {formatPrice(product.precio_base)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isAvailable ? 'success' : 'neutral'}>
                {isAvailable ? 'Disponible' : 'No disponible'}
              </Badge>
              {!product.hay_stock ? (
                <span className="text-sm text-ink-muted">Sin stock por el momento.</span>
              ) : null}
            </div>

            <p className="text-base leading-7 text-ink-muted">{product.descripcion}</p>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Categorías
            </h2>
            {product.categorias.length === 0 ? (
              <p className="text-sm text-ink-subtle">Sin categorías.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {product.categorias.map((category) => (
                  <Badge
                    key={category.id}
                    variant={category.es_principal ? 'brand' : 'neutral'}
                  >
                    {category.nombre}
                    {category.es_principal ? ' · Principal' : ''}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Ingredientes
            </h2>
            {product.ingredientes.length === 0 ? (
              <p className="text-sm text-ink-subtle">Sin ingredientes informados.</p>
            ) : (
              <ul className="flex flex-wrap gap-2" aria-label="Ingredientes del producto">
                {product.ingredientes.map((ingredient) => (
                  <li key={ingredient.id}>
                    <Badge
                      variant={ingredient.es_alergeno ? 'warning' : 'neutral'}
                      className="gap-1.5 px-3 py-1"
                    >
                      {ingredient.es_alergeno ? (
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : null}
                      <span>{ingredient.nombre}</span>
                      {ingredient.es_alergeno ? (
                        <span className="sr-only">(alérgeno)</span>
                      ) : null}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            {hasAllergens ? (
              <p className="inline-flex items-center gap-1.5 text-sm text-warning-800">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                <span>Los ingredientes marcados son alérgenos.</span>
              </p>
            ) : null}
          </div>

          {showAddToCart ? (
            <Card padding="md" className="bg-surface-warm/40">
              <AddToCartControl product={product} />
            </Card>
          ) : null}
        </div>
      </div>
    </PageContainer>
  )
}
