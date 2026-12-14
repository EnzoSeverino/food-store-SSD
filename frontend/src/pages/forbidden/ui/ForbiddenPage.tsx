import { Link } from 'react-router-dom'

import { homePathForRoles } from '@/shared/config/navigation'
import { useAuthStore } from '@/shared/stores/auth-store'

export function ForbiddenPage() {
  const roles = useAuthStore((state) => state.user?.roles) ?? []
  const homePath = homePathForRoles(roles)

  return (
    <section className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-semibold text-slate-900">Acceso denegado</h1>
      <p className="mt-4 text-base text-slate-600">
        No tenés los permisos necesarios para ver esta sección.
      </p>
      <Link
        to={homePath}
        className="mt-6 inline-block text-sm font-medium text-brand-700 underline"
      >
        Volver al inicio
      </Link>
    </section>
  )
}
