import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-semibold text-slate-900">Página no encontrada</h1>
      <p className="mt-4 text-base text-slate-600">
        La ruta que buscás no existe o cambió de lugar.
      </p>
      <Link to="/" className="mt-6 inline-block text-sm font-medium text-brand-700 underline">
        Volver al inicio
      </Link>
    </section>
  )
}
