import { Banknote, CreditCard, Landmark, Wallet } from 'lucide-react'

import { cn } from '@/shared/lib'

export interface PaymentIconProps {
  formaPago: string
  className?: string
}

export function PaymentIcon({ formaPago, className }: PaymentIconProps) {
  const iconClass = cn('size-4', className)

  if (formaPago === 'EFECTIVO') {
    return <Banknote className={iconClass} aria-hidden="true" />
  }
  if (formaPago === 'MERCADOPAGO') {
    return <Wallet className={iconClass} aria-hidden="true" />
  }
  if (formaPago === 'TRANSFERENCIA') {
    return <Landmark className={iconClass} aria-hidden="true" />
  }
  return <CreditCard className={iconClass} aria-hidden="true" />
}
