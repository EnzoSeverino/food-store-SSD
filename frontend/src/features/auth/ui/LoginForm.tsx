import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import { Button, Input } from '@/shared/ui'

import { mapAuthError } from '../model/errors'
import { validateEmail, validatePassword } from '../model/validation'
import { firstError } from './field-error'

export interface LoginValues {
  email: string
  password: string
}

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
      {formError ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {formError}
        </p>
      ) : null}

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
          <Input
            label="Contraseña"
            type="password"
            name={field.name}
            autoComplete="current-password"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.password ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Button type="submit" loading={isSubmitting || submitting}>
            Iniciar sesión
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
