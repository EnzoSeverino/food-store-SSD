interface ConfigErrorProps {
  variable: string
  reason: string
}

export function ConfigError({ variable, reason }: ConfigErrorProps) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold text-red-700">Configuración inválida</h1>
      <p className="text-base text-slate-700">
        La aplicación no puede iniciar porque falta una variable de entorno o su valor no es válido.
      </p>
      <dl className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <dt className="font-semibold">Variable</dt>
        <dd className="mb-2">
          <code>{variable}</code>
        </dd>
        <dt className="font-semibold">Motivo</dt>
        <dd>{reason}</dd>
      </dl>
      <p className="text-sm text-slate-600">
        Revisá el archivo <code>frontend/.env</code> y reiniciá el servidor de desarrollo.
      </p>
    </main>
  )
}
