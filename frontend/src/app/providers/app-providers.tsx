import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import type { ComponentProps, ReactNode } from 'react'
import { RouterProvider } from 'react-router-dom'

import { AppErrorBoundary } from './error-boundary'
import { queryClient as defaultQueryClient } from './query-client'
import { SessionBootstrap } from './session-bootstrap'
import { ThemeSync } from './theme-sync'
import { ToasterContainer } from './toaster-container'

type AppRouter = ComponentProps<typeof RouterProvider>['router']

interface AppProvidersProps {
  children?: ReactNode
  router?: AppRouter
  queryClient?: QueryClient
}

export function AppProviders({
  children,
  router,
  queryClient = defaultQueryClient,
}: AppProvidersProps) {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <SessionBootstrap />
        <ThemeSync />
        <ToasterContainer />
        {router ? <RouterProvider router={router} /> : children}
      </QueryClientProvider>
    </AppErrorBoundary>
  )
}
