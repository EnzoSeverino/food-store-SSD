import type { ComponentProps } from 'react'
import type { RouterProvider } from 'react-router-dom'

import { AppProviders } from '@/app/providers/app-providers'

type AppRouter = ComponentProps<typeof RouterProvider>['router']

interface AppProps {
  router: AppRouter
}

export function App({ router }: AppProps) {
  return <AppProviders router={router} />
}
