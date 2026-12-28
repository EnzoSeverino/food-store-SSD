import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import loginChefDeliveryImg from '@/shared/assets/login-chef-delivery.jpg'
import { cn } from '@/shared/lib/cn'

export interface AuthSplitLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
}

const tabLinkClasses = ({ isActive }: { isActive: boolean }) =>
  cn(
    'border-b-2 pb-3 text-center text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
    isActive
      ? 'border-brand-600 font-semibold text-brand-600'
      : 'border-transparent font-medium text-ink-muted hover:text-ink',
  )

export function AuthSplitLayout({ title, subtitle, children }: AuthSplitLayoutProps) {
  const location = useLocation()

  return (
    <div className="grid flex-1 grid-cols-1 lg:grid-cols-2">
      <section className="flex flex-col items-center justify-center bg-surface-warm px-6 py-6 text-center sm:p-10 lg:p-12">
        <div className="flex w-full max-w-md flex-col items-center gap-4 sm:gap-6">
          <img
            src={loginChefDeliveryImg}
            alt="Ilustración de chef y repartidor en bicicleta de Food Store"
            className="h-36 w-36 rounded-xl object-cover sm:h-64 sm:w-64 lg:h-80 lg:w-80"
          />
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.25px] text-balance text-ink sm:text-[36px] sm:leading-[44px] sm:tracking-[-0.5px]">
              Sabor a tu puerta
            </h2>
            <p className="text-[15px] leading-[22px] text-pretty text-ink-muted">
              Tu comida favorita, gestionada y entregada con amor.
            </p>
            <p className="text-[13px] font-medium text-ink-muted">Food Store SaaS &amp; Delivery</p>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-surface p-5 sm:p-8 lg:p-16">
        <div className="flex w-full max-w-md flex-col gap-6">
          <nav
            aria-label="Modo de autenticación"
            className="grid grid-cols-2 border-b border-border"
          >
            <NavLink to="/login" end state={location.state} className={tabLinkClasses}>
              Iniciar sesión
            </NavLink>
            <NavLink to="/register" end state={location.state} className={tabLinkClasses}>
              Crear cuenta
            </NavLink>
          </nav>

          <div className="flex flex-col gap-1">
            <h1 className="font-display text-[22px] leading-[28px] font-bold tracking-[-0.2px] text-ink">
              {title}
            </h1>
            <p className="text-sm text-ink-muted">{subtitle}</p>
          </div>

          {children}

          <div className="border-t border-border pt-5 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Volver al catálogo
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
