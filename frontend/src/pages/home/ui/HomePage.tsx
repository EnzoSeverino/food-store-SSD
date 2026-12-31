import { Megaphone, SearchX } from 'lucide-react'

import { Alert, Button, EmptyState, Pagination } from '@/shared/ui'

import { CATALOG_PAGE_SIZE, useCatalogController } from '../model/use-catalog-controller'
import { CatalogFiltersCard } from './CatalogFiltersCard'
import { CatalogSkeleton } from './CatalogSkeleton'
import { CatalogToolbar } from './CatalogToolbar'
import { CategoryChips } from './CategoryChips'
import { FloatingCartBar } from './FloatingCartBar'
import { ProductCard } from './ProductCard'

export function HomePage() {
  const controller = useCatalogController()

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

      <CatalogToolbar
        busqueda={controller.busqueda}
        onBusquedaChange={controller.setBusqueda}
        zonaEntrega={controller.zonaEntrega}
        horarioAtencion={controller.horarioAtencion}
      />

      <CategoryChips
        rootCategories={controller.rootCategories}
        selectedCategoria={controller.categoria}
        onSelect={controller.setCategoria}
      />

      <CatalogFiltersCard
        categoria={controller.categoria}
        categoryOptions={controller.categoryOptions}
        precioMin={controller.precioMin}
        precioMax={controller.precioMax}
        hasInvalidRange={controller.hasInvalidRange}
        allergenIngredients={controller.allergenIngredients}
        allergensLoading={controller.allergensLoading}
        excludedAllergens={controller.excludedAllergens}
        onCategoriaChange={controller.setCategoria}
        onPrecioMinChange={controller.setPrecioMin}
        onPrecioMaxChange={controller.setPrecioMax}
        onToggleAllergen={controller.toggleAllergen}
        onClearFilters={controller.clearFilters}
      />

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

      {controller.canUseCart ? (
        <FloatingCartBar
          itemCount={controller.cartItemCount}
          total={controller.cartTotal}
          activeToastCount={controller.activeToastCount}
        />
      ) : null}
    </section>
  )
}
