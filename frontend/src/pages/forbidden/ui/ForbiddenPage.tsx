import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'

import { homePathForRoles } from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'
import { Badge, buttonVariants, Card, PageContainer } from '@/shared/ui'

export function ForbiddenPage() {
  const roles = useAuthStore((state) => state.user?.roles) ?? []
  const homePath = homePathForRoles(roles)

  return (
    <PageContainer size="sm" className="py-16">
      <Card padding="lg" className="flex flex-col items-center text-center">
        <div
          aria-hidden="true"
          className="inline-flex size-14 items-center justify-center rounded-full border border-warning-200 bg-warning-50 text-warning-700"
        >
          <ShieldAlert className="size-7" />
        </div>
        <Badge variant="warning" className="mt-4 font-mono tabular-nums">
          403
        </Badge>
        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink">
          Acceso denegado
        </h1>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          No tenés los permisos necesarios para ver esta sección.
        </p>
        <Link to={homePath} className={`${buttonVariants('primary')} mt-6`}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver al inicio
        </Link>
      </Card>
    </PageContainer>
  )
}
