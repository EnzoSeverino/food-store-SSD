import { Link, Outlet } from 'react-router-dom'

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <Link to="/" className="text-lg font-semibold text-brand-700">
            Food Store
          </Link>
          <nav className="flex items-center gap-4 text-sm text-slate-600">
            <Link to="/login" className="hover:text-brand-700">
              Iniciar sesión
            </Link>
            <Link to="/register" className="hover:text-brand-700">
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
