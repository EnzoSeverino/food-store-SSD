import { Link, useNavigate } from 'react-router-dom'

import { LoginForm, useLogin } from '@/features/auth'

export function LoginPage() {
  const navigate = useNavigate()
  const login = useLogin()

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
            await login.mutateAsync(values)
            navigate('/')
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
