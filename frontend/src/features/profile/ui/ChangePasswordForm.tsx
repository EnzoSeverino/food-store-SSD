import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import type { ChangePasswordPayload } from '@/shared/api'
import { Button, Input } from '@/shared/ui'

import { mapProfileError } from '../model/errors'
import { validatePassword } from '../model/validation'
import { firstError } from './field-error'

export type ChangePasswordFormValues = ChangePasswordPayload

export interface ChangePasswordFormProps {
  onSubmit: (values: ChangePasswordFormValues) => void | Promise<void>
  error?: unknown
  isSubmitting?: boolean
}

export function ChangePasswordForm({ onSubmit, error, isSubmitting = false }: ChangePasswordFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: {
      current_password: '',
      new_password: '',
    },
    onSubmit: async ({ value }) => {
      await onSubmit(value)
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
        name="current_password"
        validators={{
          onChange: ({ value }) => (value ? undefined : 'La contraseña actual es obligatoria.'),
        }}
      >
        {(field) => (
          <Input
            label="Contraseña actual"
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

      <form.Field
        name="new_password"
        validators={{
          onChange: ({ value }) => validatePassword(value),
        }}
      >
        {(field) => (
          <Input
            label="Nueva contraseña"
            type="password"
            name={field.name}
            autoComplete="new-password"
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.new_password ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <Button type="submit" loading={isSubmitting || submitting}>
            Cambiar contraseña
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
