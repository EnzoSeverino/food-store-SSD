import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'

import { Button, buttonVariants } from '@/shared/ui'

interface ErrorFallbackViewProps {
  title?: string
  description?: string
  onReload?: () => void
  onReset?: () => void
  homeHref?: string
}

function ErrorFallbackView({
  title = 'Ocurrió un error inesperado',
  description = 'Algo salió mal al mostrar esta pantalla. Podés recargar la página o volver al inicio.',
  onReload,
  onReset,
  homeHref = '/',
}: ErrorFallbackViewProps) {
  const handleReload = () => {
    if (onReload) {
      onReload()
      return
    }
    window.location.reload()
  }

  return (
    <section
      role="alert"
      className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center"
    >
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-3 text-sm text-slate-600">{description}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button type="button" onClick={handleReload}>
          Recargar página
        </Button>
        {onReset ? (
          <a
            href={homeHref}
            onClick={onReset}
            className={buttonVariants('secondary')}
          >
            Volver al inicio
          </a>
        ) : (
          <Link to={homeHref} className={buttonVariants('secondary')}>
            Volver al inicio
          </Link>
        )}
      </div>
    </section>
  )
}

export interface AppErrorBoundaryProps {
  children: ReactNode
  onReset?: () => void
}

interface AppErrorBoundaryState {
  hasError: boolean
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo) {
    // Error captured by boundary to prevent a blank screen.
  }

  private handleReset = () => {
    this.setState({ hasError: false })
    this.props.onReset?.()
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallbackView onReset={this.handleReset} />
    }

    return this.props.children
  }
}

export function RouteErrorFallback() {
  const error = useRouteError()
  const description = isRouteErrorResponse(error)
    ? `No pudimos cargar esta sección (${error.status}). Podés recargar la página o volver al inicio.`
    : 'Algo salió mal al cargar esta sección. Podés recargar la página o volver al inicio.'

  return <ErrorFallbackView description={description} />
}
