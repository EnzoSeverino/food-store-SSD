import { ConfigField } from '@/features/system-config'
import { Button, Skeleton } from '@/shared/ui'

import {
  CONFIG_SAVED_MESSAGE,
  useAdminConfiguracionController,
} from '../model/use-admin-configuracion-controller'

export { CONFIG_SAVED_MESSAGE }

export function AdminConfiguracionPage() {
  const controller = useAdminConfiguracionController()

  return (
    <section className="mx-auto max-w-4xl px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Configuración</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ajustá los parámetros operativos del sistema. Los cambios se aplican al instante.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        {controller.isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando configuración...
            </p>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : null}

        {!controller.isLoading && controller.isError ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {controller.loadError ?? 'Ocurrió un error inesperado.'}
          </p>
        ) : null}

        {!controller.isLoading && !controller.isError && controller.hasData ? (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => void controller.handleSubmit(event)}
          >
            <div className="grid gap-4 md:grid-cols-2">
              {controller.items.map((item) => (
                <ConfigField
                  key={item.clave}
                  item={item}
                  value={controller.drafts[item.clave] ?? item.valor}
                  error={controller.saveError.fields[item.clave] ?? controller.clientErrors[item.clave]}
                  disabled={controller.isPending}
                  onChange={(value) => controller.handleChange(item.clave, value)}
                />
              ))}
            </div>

            {controller.saveError.form ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {controller.saveError.form}
              </p>
            ) : null}

            {controller.successMessage ? (
              <p
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              >
                {controller.successMessage}
              </p>
            ) : null}

            <div>
              <Button type="submit" loading={controller.isPending} disabled={controller.saveDisabled}>
                Guardar cambios
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </section>
  )
}
