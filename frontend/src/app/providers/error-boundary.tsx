import { AlertTriangle } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'

import { Button, buttonVariants, Card, PageContainer } from '@/shared/ui'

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
    <PageContainer size="sm" className="flex min-h-[60vh] items-center justify-center py-16">
      <Card role="alert" padding="lg" className="flex w-full flex-col items-center text-center">
        <div
          aria-hidden="true"
          className="inline-flex size-14 items-center justify-center rounded-full border border-danger-200 bg-danger-50 text-danger-700"
        >
          <AlertTriangle className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">
          {title}
        </h1>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">{description}</p>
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
      </Card>
    </PageContainer>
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
