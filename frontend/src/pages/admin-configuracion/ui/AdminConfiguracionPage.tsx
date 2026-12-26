import { useEffect, useState, type FormEvent } from 'react'

import {
  ConfigField,
  buildConfigUpdatePayload,
  mapConfigError,
  useConfiguracion,
  useUpdateConfiguracion,
  validateConfigValue,
  type ConfigErrorView,
} from '@/features/system-config'
import { Button, Skeleton } from '@/shared/ui'

const EMPTY_ERRORS: ConfigErrorView = { form: null, fields: {} }
export const CONFIG_SAVED_MESSAGE = 'Configuración guardada.'

function draftsFrom(items: Array<{ clave: string; valor: string }>): Record<string, string> {
  return Object.fromEntries(items.map((item) => [item.clave, item.valor]))
}

export function AdminConfiguracionPage() {
  const { data, isLoading, isError, error } = useConfiguracion()
  const updateMutation = useUpdateConfiguracion()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [isDirty, setIsDirty] = useState(false)
  const [saveError, setSaveError] = useState<ConfigErrorView>(EMPTY_ERRORS)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const items = data?.items ?? []

  useEffect(() => {
    if (data && !isDirty) {
      setDrafts(draftsFrom(data.items))
    }
  }, [data, isDirty])

  const clientErrors: Record<string, string> = {}
  for (const item of items) {
    const draft = drafts[item.clave] ?? item.valor
    const message = validateConfigValue(item.tipo, draft)

    if (message) {
      clientErrors[item.clave] = message
    }
  }

  const hasInvalidDraft = Object.keys(clientErrors).length > 0
  const payload = hasInvalidDraft ? null : buildConfigUpdatePayload(items, drafts)
  const saveDisabled = updateMutation.isPending || payload === null
  const loadError = mapConfigError(error).form

  function handleChange(clave: string, value: string) {
    setIsDirty(true)
    setDrafts((current) => ({ ...current, [clave]: value }))
    setSuccessMessage(null)
    setSaveError(EMPTY_ERRORS)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (saveDisabled || payload === null) {
      return
    }

    setSuccessMessage(null)
    setSaveError(EMPTY_ERRORS)

    try {
      const response = await updateMutation.mutateAsync(payload)
      setDrafts(draftsFrom(response.items))
      setIsDirty(false)
      setSuccessMessage(CONFIG_SAVED_MESSAGE)
    } catch (submitError) {
      setSaveError(mapConfigError(submitError, payload))
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Configuración</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ajustá los parámetros operativos del sistema. Los cambios se aplican al instante.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando configuración...
            </p>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {loadError ?? 'Ocurrió un error inesperado.'}
          </p>
        ) : null}

        {!isLoading && !isError && data ? (
          <form noValidate className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
            <div className="grid gap-4 md:grid-cols-2">
              {items.map((item) => (
                <ConfigField
                  key={item.clave}
                  item={item}
                  value={drafts[item.clave] ?? item.valor}
                  error={saveError.fields[item.clave] ?? clientErrors[item.clave]}
                  disabled={updateMutation.isPending}
                  onChange={(value) => handleChange(item.clave, value)}
                />
              ))}
            </div>

            {saveError.form ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {saveError.form}
              </p>
            ) : null}

            {successMessage ? (
              <p
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              >
                {successMessage}
              </p>
            ) : null}

            <div>
              <Button type="submit" loading={updateMutation.isPending} disabled={saveDisabled}>
                Guardar cambios
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </section>
  )
}
