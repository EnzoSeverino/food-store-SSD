import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import { Button, Input } from '@/shared/ui'

import { mapAuthError } from '../model/errors'
import { validateEmail, validateName, validatePassword } from '../model/validation'
import { firstError } from './field-error'

export interface RegisterValues {
  nombre: string
  apellido: string
  email: string
  password: string
}

export interface RegisterFormProps {
  onSubmit: (values: RegisterValues) => void | Promise<void>
  error?: unknown
  isSubmitting?: boolean
}

export function RegisterForm({ onSubmit, error, isSubmitting = false }: RegisterFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: {
      nombre: '',
      apellido: '',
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
        name="nombre"
        validators={{
          onChange: ({ value }) => validateName(value, 'El nombre'),
        }}
      >
        {(field) => (
          <Input
            label="Nombre"
            name={field.name}
            autoComplete="given-name"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.nombre ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field
        name="apellido"
        validators={{
          onChange: ({ value }) => validateName(value, 'El apellido'),
        }}
      >
        {(field) => (
          <Input
            label="Apellido"
            name={field.name}
            autoComplete="family-name"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.apellido ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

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
            autoComplete="new-password"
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
            Crear cuenta
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
