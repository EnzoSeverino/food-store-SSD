import { Save } from 'lucide-react'

import { ConfigField } from '@/features/system-config'
import { Alert, Button, PageContainer, Skeleton } from '@/shared/ui'

import {
  CONFIG_SAVED_MESSAGE,
  useAdminConfiguracionController,
} from '../model/use-admin-configuracion-controller'

export { CONFIG_SAVED_MESSAGE }

export function AdminConfiguracionPage() {
  const controller = useAdminConfiguracionController()

  return (
    <PageContainer size="lg">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Configuración
        </h1>
        <p className="text-sm text-ink-muted">
          Ajustá los parámetros operativos del sistema. Los cambios se aplican al instante.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando configuración...
            </p>
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <Alert variant="error">{controller.loadError ?? 'Ocurrió un error inesperado.'}</Alert>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.hasData ? (
          <form
            noValidate
            className="space-y-5"
            onSubmit={(event) => void controller.handleSubmit(event)}
          >
            <div className="grid gap-4 md:grid-cols-2">
              {controller.items.map((item) => (
                <ConfigField
                  key={item.clave}
                  item={item}
                  value={controller.drafts[item.clave] ?? item.valor}
                  error={
                    controller.saveError.fields[item.clave] ?? controller.clientErrors[item.clave]
                  }
                  disabled={controller.isPending}
                  onChange={(value) => controller.handleChange(item.clave, value)}
                />
              ))}
            </div>

            {controller.saveError.form ? (
              <Alert variant="error">{controller.saveError.form}</Alert>
            ) : null}

            {controller.successMessage ? (
              <Alert variant="success">{controller.successMessage}</Alert>
            ) : null}

            <div className="flex justify-end border-t border-border pt-4">
              <Button
                type="submit"
                loading={controller.isPending}
                disabled={controller.saveDisabled}
              >
                <Save className="size-4" aria-hidden="true" />
                Guardar cambios
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </PageContainer>
  )
}
