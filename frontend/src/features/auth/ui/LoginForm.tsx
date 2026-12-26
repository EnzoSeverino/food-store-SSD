import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import { firstError, validateEmail, validatePassword } from '@/shared/lib'
import { Alert, Button, Input } from '@/shared/ui'

import { mapAuthError } from '../model/errors'
import type { LoginValues } from '../model/types'
import { PasswordInput } from './PasswordInput'

export type { LoginValues }

export interface LoginFormProps {
  onSubmit: (values: LoginValues) => void | Promise<void>
  error?: unknown
  isSubmitting?: boolean
}

export function LoginForm({ onSubmit, error, isSubmitting = false }: LoginFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    onSubmit: async ({ value }) => {
      await onSubmit(value)
    },
  })

  useEffect(() => {
    const mapped = mapAuthError(error)
    setFieldErrors(mapped.fields)
    setFormError(mapped.form)
  }, [error])

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setFormError(null)
        setFieldErrors({})
        void form.handleSubmit()
      }}
    >
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <form.Field
        name="email"
        validators={{
          onChange: ({ value }) => validateEmail(value),
        }}
      >
        {(field) => (
          <Input
            label="Email"
            type="email"
            name={field.name}
            autoComplete="email"
            placeholder="nombre@ejemplo.com"
            className="h-11"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.email ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field
        name="password"
        validators={{
          onChange: ({ value }) => validatePassword(value),
        }}
      >
        {(field) => (
          <PasswordInput
            label="Contraseña"
            name={field.name}
            autoComplete="current-password"
            placeholder="Ingresá tu contraseña"
            className="h-11"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.password ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Button
            type="submit"
            size="lg"
            className="mt-2 w-full"
            loading={isSubmitting || submitting}
          >
            Iniciar sesión
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
