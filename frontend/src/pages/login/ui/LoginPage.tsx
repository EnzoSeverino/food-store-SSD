import { Link, useLocation, useNavigate } from 'react-router-dom'

import { LoginForm, useLogin } from '@/features/auth'
import { postAuthPath } from '@/shared/lib'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const login = useLogin()
  const from = (location.state as { from?: unknown } | null)?.from

  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Iniciar sesión</h1>
        <p className="mt-2 text-sm text-slate-600">
          Accedé con tu email y contraseña para continuar.
        </p>
      </div>

      <LoginForm
        onSubmit={async (values) => {
          try {
            const user = await login.mutateAsync(values)
            navigate(postAuthPath(from, user.roles), { replace: true })
          } catch {
            // The mutation error is rendered by the form.
          }
        }}
        error={login.error}
        isSubmitting={login.isPending}
      />

      <p className="text-sm text-slate-600">
        ¿No tenés cuenta?{' '}
        <Link className="font-medium text-brand-600 hover:underline" to="/register">
          Crear cuenta
        </Link>
      </p>
    </section>
  )
}
