import { useLocation, useNavigate } from 'react-router-dom'

import {
  AuthSplitLayout,
  GoogleSignInButton,
  LoginForm,
  useGoogleLogin,
  useLogin,
} from '@/features/auth'
import { postAuthPath } from '@/shared/lib'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const login = useLogin()
  const googleLogin = useGoogleLogin()
  const from = (location.state as { from?: unknown } | null)?.from

  return (
    <AuthSplitLayout
      title="Iniciar sesión"
      subtitle="Accedé con tu email y contraseña para continuar."
    >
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
      <GoogleSignInButton
        onCredential={async (credential) => {
          try {
            const user = await googleLogin.mutateAsync(credential)
            navigate(postAuthPath(from, user.roles), { replace: true })
          } catch {
            // The mutation error is rendered by the button section.
          }
        }}
        error={googleLogin.error}
        isPending={googleLogin.isPending}
        text="continue_with"
      />
    </AuthSplitLayout>
  )
}
