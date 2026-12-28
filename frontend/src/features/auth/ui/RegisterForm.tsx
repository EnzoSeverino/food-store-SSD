import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import { firstError, validateEmail, validateName, validatePassword } from '@/shared/lib'
import { Alert, Button, Input } from '@/shared/ui'

import { mapAuthError } from '../model/errors'
import type { RegisterValues } from '../model/types'
import { PasswordInput } from './PasswordInput'

export type { RegisterValues }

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
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              placeholder="Nombre"
              className="h-11"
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
              placeholder="Apellido"
              className="h-11"
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              error={fieldErrors.apellido ?? firstError(field.state.meta.errors)}
            />
          )}
        </form.Field>
      </div>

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
            autoComplete="new-password"
            placeholder="Mínimo 8 caracteres"
            hint="Al menos 8 caracteres."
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
            Crear cuenta
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
