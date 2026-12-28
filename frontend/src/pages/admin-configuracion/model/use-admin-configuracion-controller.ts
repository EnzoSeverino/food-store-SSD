import { useEffect, useState, type FormEvent } from 'react'

import {
  buildConfigUpdatePayload,
  mapConfigError,
  useConfiguracion,
  useUpdateConfiguracion,
  validateConfigValue,
  type ConfigErrorView,
} from '@/features/system-config'

const EMPTY_ERRORS: ConfigErrorView = { form: null, fields: {} }
export const CONFIG_SAVED_MESSAGE = 'Configuración guardada.'

function draftsFrom(items: Array<{ clave: string; valor: string }>): Record<string, string> {
  return Object.fromEntries(items.map((item) => [item.clave, item.valor]))
}

export function useAdminConfiguracionController() {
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

  return {
    items,
    hasData: Boolean(data),
    isLoading,
    isError,
    loadError,
    drafts,
    clientErrors,
    saveError,
    successMessage,
    isPending: updateMutation.isPending,
    saveDisabled,
    handleChange,
    handleSubmit,
  }
}
