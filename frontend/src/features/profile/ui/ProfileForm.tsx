import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import type { UpdateProfilePayload } from '@/shared/api'
import { Button, Input } from '@/shared/ui'

import { mapProfileError } from '../model/errors'
import { validateEmail, validateName } from '../model/validation'
import { firstError } from './field-error'

export type ProfileFormValues = UpdateProfilePayload

export interface ProfileFormProps {
  initialValues: ProfileFormValues
  onSubmit: (values: ProfileFormValues) => void | Promise<void>
  error?: unknown
  isSubmitting?: boolean
}

export function ProfileForm({ initialValues, onSubmit, error, isSubmitting = false }: ProfileFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const normalizedInitialEmail = initialValues.email.trim().toLowerCase()

  const form = useForm({
    defaultValues: {
      nombre: initialValues.nombre,
      apellido: initialValues.apellido,
      email: initialValues.email,
      current_password: '',
    },
    onSubmit: async ({ value }) => {
      const emailChanged = value.email.trim().toLowerCase() !== normalizedInitialEmail

      if (emailChanged && !value.current_password) {
        setFieldErrors({
          current_password: 'Ingresá tu contraseña actual para cambiar el email.',
        })
        return
      }

      const payload: ProfileFormValues = {
        nombre: value.nombre,
        apellido: value.apellido,
        email: value.email,
        ...(emailChanged ? { current_password: value.current_password } : {}),
      }

      await onSubmit(payload)
    },
  })

  useEffect(() => {
    const mapped = mapProfileError(error)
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

      <form.Subscribe
        selector={(state) => state.values.email.trim().toLowerCase() !== normalizedInitialEmail}
      >
        {(emailChanged) =>
          emailChanged ? (
            <form.Field name="current_password">
              {(field) => (
                <Input
                  label="Contraseña actual (para cambiar email)"
                  type="password"
                  name={field.name}
                  autoComplete="current-password"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  error={fieldErrors.current_password ?? firstError(field.state.meta.errors)}
                />
              )}
            </form.Field>
          ) : null
        }
      </form.Subscribe>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Button type="submit" loading={isSubmitting || submitting}>
            Guardar cambios
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
