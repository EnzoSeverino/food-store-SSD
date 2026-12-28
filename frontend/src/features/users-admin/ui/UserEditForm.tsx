import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import type { UpdateAdminUserPayload } from '@/shared/api'
import { firstError, validateEmail, validateName } from '@/shared/lib'
import type { Role } from '@/shared/stores/auth-store'
import { Alert, Button, Input } from '@/shared/ui'

import { mapAdminUserError } from '../model/errors'
import { ROLE_LABELS, ROLE_OPTIONS } from '../model/format'

export type UserEditFormValues = UpdateAdminUserPayload

export interface UserEditFormProps {
  initialValues: UserEditFormValues
  onSubmit: (values: UserEditFormValues) => void | Promise<void>
  onCancel?: () => void
  error?: unknown
  isSubmitting?: boolean
}

function validateRoles(value: Role[]): string | undefined {
  return value.length > 0 ? undefined : 'Seleccioná al menos un rol.'
}

export function UserEditForm({
  initialValues,
  onSubmit,
  onCancel,
  error,
  isSubmitting = false,
}: UserEditFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: initialValues,
    onSubmit: async ({ value }) => {
      await onSubmit({
        nombre: value.nombre,
        apellido: value.apellido,
        email: value.email,
        roles: [...value.roles],
      })
    },
  })

  useEffect(() => {
    const mapped = mapAdminUserError(error)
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
        name="roles"
        validators={{
          onChange: ({ value }) => validateRoles(value),
        }}
      >
        {(field) => {
          const rolesError = fieldErrors.roles ?? firstError(field.state.meta.errors)

          return (
            <fieldset className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3.5">
              <legend className="px-1 text-sm font-semibold text-ink">Roles</legend>
              <div className="flex flex-wrap gap-3">
                {ROLE_OPTIONS.map((role) => (
                  <label
                    key={role}
                    className="flex cursor-pointer items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="checkbox"
                      name={field.name}
                      value={role}
                      checked={field.state.value.includes(role)}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...field.state.value, role]
                          : field.state.value.filter((item) => item !== role)
                        field.handleChange(next)
                      }}
                      onBlur={field.handleBlur}
                      className="size-4 rounded border-border-strong text-brand-600 accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    />
                    {ROLE_LABELS[role]}
                  </label>
                ))}
              </div>
              {rolesError ? (
                <p role="alert" className="text-sm text-danger-700">
                  {rolesError}
                </p>
              ) : null}
            </fieldset>
          )
        }}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="submit" loading={isSubmitting || submitting}>
              Guardar cambios
            </Button>
            {onCancel ? (
              <Button
                type="button"
                variant="secondary"
                onClick={onCancel}
                disabled={isSubmitting || submitting}
              >
                Cancelar
              </Button>
            ) : null}
          </div>
        )}
      </form.Subscribe>
    </form>
  )
}
