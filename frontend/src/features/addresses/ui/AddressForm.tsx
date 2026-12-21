import { useForm } from '@tanstack/react-form'
import { useEffect, useState } from 'react'

import type { AddressPayload } from '@/shared/api'
import { Button, Input } from '@/shared/ui'

import { mapAddressError } from '../model/errors'

export type AddressFormValues = {
  calle: string
  numero: string
  piso_departamento: string
  ciudad: string
  codigo_postal: string
}

export interface AddressFormProps {
  initialValues?: AddressFormValues
  onSubmit: (values: AddressPayload) => void | Promise<void>
  onCancel?: () => void
  error?: unknown
  isSubmitting?: boolean
  submitLabel?: string
}

function required(value: string, label: string): string | undefined {
  if (!value.trim()) return `${label} es obligatorio.`
  return undefined
}

function firstError(errors: unknown[]): string | undefined {
  const first = errors.find((e) => typeof e === 'string' && e.length > 0)
  return typeof first === 'string' ? first : undefined
}

const EMPTY: AddressFormValues = {
  calle: '',
  numero: '',
  piso_departamento: '',
  ciudad: '',
  codigo_postal: '',
}

export function AddressForm({
  initialValues,
  onSubmit,
  onCancel,
  error,
  isSubmitting = false,
  submitLabel = 'Guardar dirección',
}: AddressFormProps) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm({
    defaultValues: initialValues ?? EMPTY,
    onSubmit: async ({ value }) => {
      await onSubmit({
        calle: value.calle,
        numero: value.numero,
        piso_departamento: value.piso_departamento.trim() ? value.piso_departamento : null,
        ciudad: value.ciudad,
        codigo_postal: value.codigo_postal,
      })
    },
  })

  useEffect(() => {
    const mapped = mapAddressError(error)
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
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {formError}
        </p>
      ) : null}

      <form.Field name="calle" validators={{ onChange: ({ value }) => required(value, 'La calle') }}>
        {(field) => (
          <Input
            label="Calle"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.calle ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field name="numero" validators={{ onChange: ({ value }) => required(value, 'El número') }}>
        {(field) => (
          <Input
            label="Número"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.numero ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field name="piso_departamento">
        {(field) => (
          <Input
            label="Piso / Departamento (opcional)"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.piso_departamento ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field name="ciudad" validators={{ onChange: ({ value }) => required(value, 'La ciudad') }}>
        {(field) => (
          <Input
            label="Ciudad"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.ciudad ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Field name="codigo_postal" validators={{ onChange: ({ value }) => required(value, 'El código postal') }}>
        {(field) => (
          <Input
            label="Código postal"
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={fieldErrors.codigo_postal ?? firstError(field.state.meta.errors)}
          />
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <div className="flex gap-3">
            <Button type="submit" loading={isSubmitting || submitting}>
              {submitLabel}
            </Button>
            {onCancel ? (
              <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting || submitting}>
                Cancelar
              </Button>
            ) : null}
          </div>
        )}
      </form.Subscribe>
    </form>
  )
}
