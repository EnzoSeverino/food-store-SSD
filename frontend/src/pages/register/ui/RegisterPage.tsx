import { Link, useLocation, useNavigate } from 'react-router-dom'

import { RegisterForm, useRegister } from '@/features/auth'
import { postAuthPath } from '@/shared/lib'

export function RegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const register = useRegister()
  const from = (location.state as { from?: unknown } | null)?.from

  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Crear cuenta</h1>
        <p className="mt-2 text-sm text-slate-600">
          Completá tus datos para empezar a comprar.
        </p>
      </div>

      <RegisterForm
        onSubmit={async (values) => {
          try {
            const user = await register.mutateAsync(values)
            navigate(postAuthPath(from, user.roles), { replace: true })
          } catch {
            // The mutation error is rendered by the form.
          }
        }}
        error={register.error}
        isSubmitting={register.isPending}
      />

      <p className="text-sm text-slate-600">
        ¿Ya tenés cuenta?{' '}
        <Link className="font-medium text-brand-600 hover:underline" to="/login">
          Iniciar sesión
        </Link>
      </p>
    </section>
  )
}
