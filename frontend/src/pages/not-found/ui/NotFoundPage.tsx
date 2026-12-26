import { ArrowLeft, Compass } from 'lucide-react'
import { Link } from 'react-router-dom'

import { homePathForRoles } from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Badge, buttonVariants, Card, PageContainer } from '@/shared/ui'

export function NotFoundPage() {
  const roles = useAuthStore((state) => state.user?.roles) ?? []
  const homePath = homePathForRoles(roles)

  return (
    <PageContainer size="sm" className="py-16">
      <Card padding="lg" className="flex flex-col items-center text-center">
        <div
          aria-hidden="true"
          className="inline-flex size-14 items-center justify-center rounded-full border border-brand-200 bg-surface-warm text-brand-700"
        >
          <Compass className="size-7" />
        </div>
        <Badge variant="brand" className="mt-4 font-mono tabular-nums">
          404
        </Badge>
        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink">
          Página no encontrada
        </h1>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          La ruta que buscás no existe o cambió de lugar.
        </p>
        <Link to={homePath} className={`${buttonVariants('primary')} mt-6`}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver al inicio
        </Link>
      </Card>
    </PageContainer>
  )
}
