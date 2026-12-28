import type { DireccionSnapshot } from '@/shared/api'
import { formatAddress, formatDateTime } from '@/shared/lib'

export { formatDateTime as formatOrderDate }

export function formatAddressSnapshot(snapshot: DireccionSnapshot): string {
  return formatAddress(snapshot)
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  MERCADOPAGO: 'MercadoPago',
  TARJETA: 'Tarjeta de crédito / débito',
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
}

export function paymentMethodLabel(codigo: string): string {
  return PAYMENT_METHOD_LABELS[codigo] ?? codigo
}
