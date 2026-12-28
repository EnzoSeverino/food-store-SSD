import {
  ArrowRight,
  Clock,
  LayoutGrid,
  MapPin,
  Megaphone,
  Plus,
  Search,
  SearchX,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import type { PublicProductSummary } from '@/features/products'
import { cn, formatPrice } from '@/shared/lib'
import { Alert, Badge, Button, EmptyState, Input, Pagination, Select, Skeleton } from '@/shared/ui'

import { CATALOG_PAGE_SIZE, useCatalogController } from '../model/use-catalog-controller'

interface ProductCardProps {
  product: PublicProductSummary
  canUseCart: boolean
  isAdding: boolean
  onQuickAdd: (product: PublicProductSummary) => void
}

function ProductCard({ product, canUseCart, isAdding, onQuickAdd }: ProductCardProps) {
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

function CatalogSkeleton() {
  return (
    <div
      role="status"
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4"
      aria-label="Cargando productos"
    >
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-xl border border-border bg-surface">
          <Skeleton className="h-44 w-full rounded-none" />
          <div className="space-y-3 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <div className="flex items-center justify-between pt-2">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-9 w-24 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function floatingCartBottomClass(activeToastCount: number): string {
  if (activeToastCount >= 3) {
    return 'bottom-56'
  }
  if (activeToastCount === 2) {
    return 'bottom-40'
  }
  if (activeToastCount === 1) {
    return 'bottom-24'
  }
  return 'bottom-6'
}

export function HomePage() {
  const controller = useCatalogController()
  const cartSummaryLabel =
    controller.cartItemCount === 1
      ? '1 producto en carrito'
      : `${controller.cartItemCount} productos en carrito`

  return (
    <section className="animate-view-in mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-5 pb-28 sm:px-6 sm:py-6 lg:px-8">
      {controller.mensajeSistema ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-border bg-surface-warm px-4 py-3 text-sm text-ink"
        >
          <Megaphone className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
          <p>{controller.mensajeSistema}</p>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Encontrá tu próxima comida
        </h1>
        <p className="max-w-2xl text-sm text-ink-muted">
          Explorá productos disponibles, filtrá por categoría o precio y ocultá los que tengan
          alérgenos que querés evitar.
        </p>
      </div>

      {/* Toolbar de búsqueda y pills de configuración pública */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex w-full min-w-0 flex-1 items-center sm:min-w-[260px] sm:max-w-xl">
          <label htmlFor="catalog-search" className="sr-only">
            Buscar
          </label>
          <Search
            className="pointer-events-none absolute left-4 size-4 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            id="catalog-search"
            name="busqueda"
            type="search"
            value={controller.busqueda}
            onChange={(event) => controller.setBusqueda(event.target.value)}
            placeholder="Buscar platos, pizzas, hamburguesas..."
            className="h-11 w-full rounded-full border border-border bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          />
        </div>

        {controller.zonaEntrega || controller.horarioAtencion ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {controller.zonaEntrega ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm text-ink">
                <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span>{controller.zonaEntrega}</span>
              </span>
            ) : null}
            {controller.horarioAtencion ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm text-ink">
                <Clock className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span>{controller.horarioAtencion}</span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Chips de categorías raíz */}
      <div
        className="flex flex-wrap items-center gap-2.5"
        role="group"
        aria-label="Categorías principales"
      >
        <button
          type="button"
          aria-pressed={controller.categoria === ''}
          onClick={() => controller.setCategoria('')}
          className={cn(
            'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            controller.categoria === ''
              ? 'border-brand-600 bg-brand-600 text-white'
              : 'border-border bg-surface text-ink hover:bg-surface-muted',
          )}
        >
          <LayoutGrid className="size-4" aria-hidden="true" />
          Todos
        </button>

        {controller.rootCategories.map((rootCategory) => {
          const isActive = controller.categoria === rootCategory.id
          return (
            <button
              key={rootCategory.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => controller.setCategoria(rootCategory.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                isActive
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-border bg-surface text-ink hover:bg-surface-muted',
              )}
            >
              {rootCategory.nombre}
            </button>
          )
        })}
      </div>

      {/* Barra de filtros avanzados */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4">
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.2fr)_140px_140px_auto]">
          <Select
            id="categoria-filter"
            label="Categoría"
            value={controller.categoria === '' ? '' : String(controller.categoria)}
            onChange={(event) => {
              const raw = event.target.value
              controller.setCategoria(raw === '' ? '' : Number(raw))
            }}
          >
            <option value="">Todas las categorías</option>
            {controller.categoryOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>

          <Input
            label="Precio mín."
            name="precio_min"
            type="number"
            min="0"
            step="0.01"
            value={controller.precioMin}
            onChange={(event) => controller.setPrecioMin(event.target.value)}
          />

          <Input
            label="Precio máx."
            name="precio_max"
            type="number"
            min="0"
            step="0.01"
            value={controller.precioMax}
            onChange={(event) => controller.setPrecioMax(event.target.value)}
          />

          <Button
            variant="ghost"
            size="sm"
            onClick={controller.clearFilters}
            className="h-10 justify-self-start lg:justify-self-auto"
          >
            Limpiar
          </Button>
        </div>

        {controller.hasInvalidRange ? (
          <Alert variant="error">El rango de precios no es válido.</Alert>
        ) : null}

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-ink">Excluir alérgenos</legend>
          {controller.allergensLoading ? (
            <p className="text-sm text-ink-subtle">Cargando alérgenos...</p>
          ) : null}
          {!controller.allergensLoading && controller.allergenIngredients.length === 0 ? (
            <p className="text-sm text-ink-subtle">No hay alérgenos cargados.</p>
          ) : null}
          {controller.allergenIngredients.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {controller.allergenIngredients.map((ingredient) => {
                const checked = controller.excludedAllergens.includes(ingredient.id)
                return (
                  <label
                    key={ingredient.id}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                      checked
                        ? 'border-brand-300 bg-brand-50 text-brand-800'
                        : 'border-border bg-surface text-ink hover:bg-surface-muted',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => controller.toggleAllergen(ingredient.id)}
                      className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    />
                    <span>{ingredient.nombre}</span>
                  </label>
                )
              })}
            </div>
          ) : null}
        </fieldset>
      </div>

      {/* Grilla de productos */}
      <div>
        {controller.isLoading ? <CatalogSkeleton /> : null}

        {controller.isError ? (
          <Alert variant="error">No se pudieron cargar los productos. Intentá de nuevo.</Alert>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
          <EmptyState
            icon={<SearchX className="size-10" />}
            title="No encontramos productos"
            description="Probá ajustar la búsqueda o limpiar los filtros."
            action={
              <Button variant="secondary" onClick={controller.clearFilters}>
                Limpiar filtros
              </Button>
            }
          />
        ) : null}

        {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {controller.items.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  canUseCart={controller.canUseCart}
                  isAdding={controller.isAddingProduct(product.id)}
                  onQuickAdd={controller.quickAddProduct}
                />
              ))}
            </div>

            <Pagination
              total={controller.total}
              skip={controller.skip}
              limit={CATALOG_PAGE_SIZE}
              onPageChange={controller.setSkip}
              itemLabel="productos"
            />
          </div>
        ) : null}
      </div>

      {/* Badge flotante del carrito (coordinado con Toaster z-50) */}
      {controller.canUseCart && controller.cartItemCount > 0 ? (
        <div
          className={cn(
            'fixed right-4 z-30 transition-[bottom] duration-200 sm:right-8',
            floatingCartBottomClass(controller.activeToastCount),
          )}
        >
          <Link
            to="/carrito"
            className="inline-flex items-center gap-4 rounded-full border border-border bg-surface px-5 py-3 text-sm font-semibold text-ink shadow-lg transition-colors hover:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:gap-6 sm:px-6 sm:py-3.5"
          >
            <span className="tabular-nums">
              {cartSummaryLabel} — {formatPrice(controller.cartTotal)}
            </span>
            <span className="inline-flex items-center gap-1 text-brand-600">
              Ver pedido
              <ArrowRight className="size-4" aria-hidden="true" />
            </span>
          </Link>
        </div>
      ) : null}
    </section>
  )
}
