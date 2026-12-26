import { Link } from 'react-router-dom'

import type { PublicProductSummary } from '@/features/products'
import { formatPrice } from '@/shared/lib'
import { Button, Input, Skeleton } from '@/shared/ui'

import { useCatalogController } from '../model/use-catalog-controller'

function ProductCard({ product }: { product: PublicProductSummary }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <img
        src={product.imagen_url}
        alt={product.nombre}
        className="h-44 w-full bg-slate-100 object-cover"
        loading="lazy"
      />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{product.nombre}</h2>
          <span className="shrink-0 text-sm font-semibold text-brand-700">{formatPrice(product.precio_base)}</span>
        </div>
        <p className="line-clamp-2 text-sm text-slate-600">{product.descripcion}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span
            className={[
              'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
              product.disponible && product.hay_stock
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-100 text-slate-700',
            ].join(' ')}
          >
            {product.disponible && product.hay_stock ? 'Disponible' : 'No disponible'}
          </span>
          <Link
            to={`/productos/${product.id}`}
            className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Ver detalle
          </Link>
        </div>
      </div>
    </article>
  )
}

function CatalogSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Cargando productos">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <Skeleton className="h-44 w-full rounded-none" />
          <div className="space-y-3 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <div className="flex justify-between pt-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-4 w-16" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function HomePage() {
  const controller = useCatalogController()

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-wide text-brand-700">Catálogo</p>
        <h1 className="text-3xl font-semibold text-slate-900">Encontrá tu próxima comida</h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Explorá productos disponibles, filtrá por categoría o precio y ocultá los que tengan alérgenos que querés evitar.
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Filtros</h2>
            <button
              type="button"
              onClick={controller.clearFilters}
              className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
            >
              Limpiar
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <Input
              label="Buscar"
              name="busqueda"
              value={controller.busqueda}
              onChange={(event) => controller.setBusqueda(event.target.value)}
              placeholder="Nombre del producto"
            />

            <div className="flex flex-col gap-1">
              <label htmlFor="categoria-filter" className="text-sm font-medium text-slate-800">
                Categoría
              </label>
              <select
                id="categoria-filter"
                value={controller.categoria === '' ? '' : String(controller.categoria)}
                onChange={(event) => {
                  const raw = event.target.value
                  controller.setCategoria(raw === '' ? '' : Number(raw))
                }}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <option value="">Todas las categorías</option>
                {controller.categoryOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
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
            </div>
            {controller.hasInvalidRange ? (
              <p role="alert" className="text-sm text-red-700">
                El rango de precios no es válido.
              </p>
            ) : null}

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-slate-800">Excluir alérgenos</legend>
              {controller.allergensLoading ? (
                <p className="text-sm text-slate-500">Cargando alérgenos...</p>
              ) : null}
              {!controller.allergensLoading && controller.allergenIngredients.length === 0 ? (
                <p className="text-sm text-slate-500">No hay alérgenos cargados.</p>
              ) : null}
              {controller.allergenIngredients.map((ingredient) => (
                <label key={ingredient.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={controller.excludedAllergens.includes(ingredient.id)}
                    onChange={() => controller.toggleAllergen(ingredient.id)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  {ingredient.nombre}
                </label>
              ))}
            </fieldset>
          </div>
        </aside>

        <div>
          {controller.isLoading ? <CatalogSkeleton /> : null}

          {controller.isError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
            >
              No se pudieron cargar los productos. Intentá de nuevo.
            </div>
          ) : null}

          {!controller.isLoading && !controller.isError && controller.items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <h2 className="text-lg font-semibold text-slate-900">No encontramos productos</h2>
              <p className="mt-2 text-sm text-slate-600">
                Probá ajustar la búsqueda o limpiar los filtros.
              </p>
              <div className="mt-4 flex justify-center">
                <Button variant="secondary" onClick={controller.clearFilters}>
                  Limpiar filtros
                </Button>
              </div>
            </div>
          ) : null}

          {!controller.isLoading && !controller.isError && controller.items.length > 0 ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {controller.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 text-sm text-slate-600">
                <span>
                  {controller.total === 0
                    ? '0 resultados'
                    : `Mostrando ${controller.skip + 1}-${Math.min(controller.skip + controller.items.length, controller.total)} de ${controller.total}`}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!controller.canPrev}
                    onClick={controller.goPrev}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!controller.canNext}
                    onClick={controller.goNext}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  )
}
