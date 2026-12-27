import { useLocation, useNavigate } from 'react-router-dom'

import {
  AuthSplitLayout,
  GoogleSignInButton,
  RegisterForm,
  useGoogleLogin,
  useRegister,
} from '@/features/auth'
import { postAuthPath } from '@/shared/lib'

export function RegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const register = useRegister()
  const googleLogin = useGoogleLogin()
  const from = (location.state as { from?: unknown } | null)?.from

  return (
    <AuthSplitLayout title="Crear cuenta" subtitle="Completá tus datos para empezar a comprar.">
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
