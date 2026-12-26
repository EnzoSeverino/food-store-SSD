interface ConfigErrorProps {
  variable: string
  reason: string
}

export function ConfigError({ variable, reason }: ConfigErrorProps) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4">
      <h1 className="font-display text-2xl font-bold text-danger-700">Configuración inválida</h1>
      <p className="text-base text-ink-muted">
        La aplicación no puede iniciar porque falta una variable de entorno o su valor no es válido.
      </p>
      <dl className="rounded-xl border border-danger-200 bg-danger-50 p-4 text-sm text-danger-800">
        <dt className="font-semibold">Variable</dt>
        <dd className="mb-2">
          <code>{variable}</code>
        </dd>
        <dt className="font-semibold">Motivo</dt>
        <dd>{reason}</dd>
      </dl>
      <p className="text-sm text-ink-subtle">
        Revisá el archivo <code>frontend/.env</code> y reiniciá el servidor de desarrollo.
      </p>
    </main>
  )
}
