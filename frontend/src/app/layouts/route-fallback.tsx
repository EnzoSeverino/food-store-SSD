import { PageContainer, Skeleton } from '@/shared/ui'

export function RouteFallback() {
  return (
    <PageContainer size="lg">
      <div
        role="status"
        aria-live="polite"
        aria-label="Cargando página"
        className="flex flex-col gap-6"
      >
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56 rounded-lg" />
          <Skeleton className="h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
        <span className="sr-only">Cargando página...</span>
      </div>
    </PageContainer>
  )
}
