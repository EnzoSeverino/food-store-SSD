import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import type { UpdateAdminUserPayload } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'
import { Button, Input } from '@/shared/ui'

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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NAME_MIN_LENGTH = 2
const NAME_MAX_LENGTH = 80

function validateName(value: string, label: string): string | undefined {
  const trimmed = value.trim()

  if (!trimmed) {
    return `${label} es obligatorio.`
  }

  if (trimmed.length < NAME_MIN_LENGTH) {
    return `${label} debe tener al menos ${NAME_MIN_LENGTH} caracteres.`
  }

  if (trimmed.length > NAME_MAX_LENGTH) {
    return `${label} no puede superar los ${NAME_MAX_LENGTH} caracteres.`
  }

  return undefined
}

function validateEmail(value: string): string | undefined {
  if (!value.trim()) {
    return 'El email es obligatorio.'
  }

  return EMAIL_PATTERN.test(value.trim()) ? undefined : 'Ingresá un email válido.'
}

function validateRoles(value: Role[]): string | undefined {
  return value.length > 0 ? undefined : 'Seleccioná al menos un rol.'
}

function firstError(errors: readonly unknown[]): string | undefined {
  const first = errors[0]

  if (!first) {
    return undefined
  }

  if (typeof first === 'string') {
    return first
  }

  if (typeof first === 'object' && first !== null && 'message' in first) {
    return String((first as { message: unknown }).message)
  }

  return undefined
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
        name="roles"
        validators={{
          onChange: ({ value }) => validateRoles(value),
        }}
      >
        {(field) => {
          const rolesError = fieldErrors.roles ?? firstError(field.state.meta.errors)

          return (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-slate-800">Roles</legend>
              <div className="flex flex-wrap gap-3">
                {ROLE_OPTIONS.map((role) => (
                  <label key={role} className="flex items-center gap-2 text-sm text-slate-700">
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
                    />
                    {ROLE_LABELS[role]}
                  </label>
                ))}
              </div>
              {rolesError ? (
                <p role="alert" className="text-sm text-red-600">
                  {rolesError}
                </p>
              ) : null}
            </fieldset>
          )
        }}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <div className="flex gap-3">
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
