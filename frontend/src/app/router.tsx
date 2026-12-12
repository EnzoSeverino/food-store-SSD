import { createBrowserRouter, type RouteObject } from 'react-router-dom'

import { PrivateLayout } from '@/app/layouts/private-layout'
import { PublicLayout } from '@/app/layouts/public-layout'
import { HomePage } from '@/pages/home'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { PerfilPage } from '@/pages/perfil'
import { RegisterPage } from '@/pages/register'

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <PrivateLayout />,
    children: [{ path: '/perfil', element: <PerfilPage /> }],
  },
]

export function createAppRouter() {
  return createBrowserRouter(routes)
}
