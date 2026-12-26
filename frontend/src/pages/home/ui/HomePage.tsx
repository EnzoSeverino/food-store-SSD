import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { useCategories } from '@/features/categories'
import { useCatalogAllergens } from '@/features/ingredients'
import { useProducts } from '@/features/products'
import type { PublicProductSummary } from '@/features/products'
import { Button, Input, Skeleton } from '@/shared/ui'

const PAGE_SIZE = 12

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(handle)
  }, [value, delayMs])
  return debounced
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(value)
}

function flattenCategoryOptions(nodes: Array<{ id: number; nombre: string; subcategories: unknown[] }>, depth = 0): Array<{ id: number; label: string }> {
  const out: Array<{ id: number; label: string }> = []
  for (const node of nodes as Array<{ id: number; nombre: string; subcategories: any[] }>) {
    out.push({ id: node.id, label: `${'\u00A0\u00A0'.repeat(depth)}${depth > 0 ? '- ' : ''}${node.nombre}` })
    if (node.subcategories?.length) out.push(...flattenCategoryOptions(node.subcategories, depth + 1))
  }
  return out
}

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
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState<number | ''>('')
  const [precioMin, setPrecioMin] = useState('')
  const [precioMax, setPrecioMax] = useState('')
  const [excludedAllergens, setExcludedAllergens] = useState<number[]>([])
  const [skip, setSkip] = useState(0)

  const debouncedBusqueda = useDebouncedValue(busqueda.trim(), 300)
  const debouncedPrecioMin = useDebouncedValue(precioMin, 300)
  const debouncedPrecioMax = useDebouncedValue(precioMax, 300)

  useEffect(() => {
    setSkip(0)
  }, [debouncedBusqueda, categoria, debouncedPrecioMin, debouncedPrecioMax, excludedAllergens])

  const categoriesQuery = useCategories()
  const allergensQuery = useCatalogAllergens()
  const allergenIngredients = useMemo(
    () => allergensQuery.data ?? [],
    [allergensQuery.data],
  )
  const categoryOptions = useMemo(
    () => flattenCategoryOptions((categoriesQuery.data ?? []) as any),
    [categoriesQuery.data],
  )

  const minValue = debouncedPrecioMin === '' ? undefined : Number(debouncedPrecioMin)
  const maxValue = debouncedPrecioMax === '' ? undefined : Number(debouncedPrecioMax)
  const hasInvalidRange =
    (debouncedPrecioMin !== '' && Number.isNaN(minValue)) ||
    (debouncedPrecioMax !== '' && Number.isNaN(maxValue)) ||
    (minValue !== undefined && maxValue !== undefined && minValue > maxValue)

  const serializedAllergens = useMemo(
    () => [...excludedAllergens].sort((a, b) => a - b).join(','),
    [excludedAllergens],
  )

  const productsQuery = useProducts(
    {
      skip,
      limit: PAGE_SIZE,
      categoria: categoria === '' ? undefined : categoria,
      busqueda: debouncedBusqueda || undefined,
      precio_min: minValue !== undefined && !Number.isNaN(minValue) ? minValue : undefined,
      precio_max: maxValue !== undefined && !Number.isNaN(maxValue) ? maxValue : undefined,
      excluir_alergenos: serializedAllergens || undefined,
    },
    { enabled: !hasInvalidRange },
  )

  const items = productsQuery.data?.items ?? []
  const total = productsQuery.data?.total ?? 0
  const canPrev = skip > 0
  const canNext = skip + PAGE_SIZE < total

  function toggleAllergen(id: number) {
    setExcludedAllergens((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    )
  }

  function clearFilters() {
    setBusqueda('')
    setCategoria('')
    setPrecioMin('')
    setPrecioMax('')
    setExcludedAllergens([])
    setSkip(0)
  }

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
              onClick={clearFilters}
              className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
            >
              Limpiar
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-4">
            <Input
              label="Buscar"
              name="busqueda"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Nombre del producto"
            />

            <div className="flex flex-col gap-1">
              <label htmlFor="categoria-filter" className="text-sm font-medium text-slate-800">
                Categoría
              </label>
              <select
                id="categoria-filter"
                value={categoria === '' ? '' : String(categoria)}
                onChange={(event) => {
                  const raw = event.target.value
                  setCategoria(raw === '' ? '' : Number(raw))
                }}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <option value="">Todas las categorías</option>
                {categoryOptions.map((option) => (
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
                value={precioMin}
                onChange={(event) => setPrecioMin(event.target.value)}
              />
              <Input
                label="Precio máx."
                name="precio_max"
                type="number"
                min="0"
                step="0.01"
                value={precioMax}
                onChange={(event) => setPrecioMax(event.target.value)}
              />
            </div>
            {hasInvalidRange ? (
              <p role="alert" className="text-sm text-red-700">
                El rango de precios no es válido.
              </p>
            ) : null}

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-slate-800">Excluir alérgenos</legend>
              {allergensQuery.isLoading ? (
                <p className="text-sm text-slate-500">Cargando alérgenos...</p>
              ) : null}
              {!allergensQuery.isLoading && allergenIngredients.length === 0 ? (
                <p className="text-sm text-slate-500">No hay alérgenos cargados.</p>
              ) : null}
              {allergenIngredients.map((ingredient) => (
                <label key={ingredient.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={excludedAllergens.includes(ingredient.id)}
                    onChange={() => toggleAllergen(ingredient.id)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  {ingredient.nombre}
                </label>
              ))}
            </fieldset>
          </div>
        </aside>

        <div>
          {productsQuery.isLoading ? <CatalogSkeleton /> : null}

          {productsQuery.isError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700"
            >
              No se pudieron cargar los productos. Intentá de nuevo.
            </div>
          ) : null}

          {!productsQuery.isLoading && !productsQuery.isError && items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <h2 className="text-lg font-semibold text-slate-900">No encontramos productos</h2>
              <p className="mt-2 text-sm text-slate-600">
                Probá ajustar la búsqueda o limpiar los filtros.
              </p>
              <div className="mt-4 flex justify-center">
                <Button variant="secondary" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              </div>
            </div>
          ) : null}

          {!productsQuery.isLoading && !productsQuery.isError && items.length > 0 ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 text-sm text-slate-600">
                <span>
                  {total === 0
                    ? '0 resultados'
                    : `Mostrando ${skip + 1}-${Math.min(skip + items.length, total)} de ${total}`}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!canPrev}
                    onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
                  >
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!canNext}
                    onClick={() => setSkip(skip + PAGE_SIZE)}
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
