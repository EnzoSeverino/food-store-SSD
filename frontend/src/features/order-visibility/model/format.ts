import type { DireccionSnapshot } from '@/shared/api'

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  MERCADOPAGO: 'MercadoPago',
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
}

export function formatOrderDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
}

export function paymentMethodLabel(codigo: string): string {
  return PAYMENT_METHOD_LABELS[codigo] ?? codigo
}

export function formatAddressSnapshot(snapshot: DireccionSnapshot): string {
  const extra = snapshot.piso_departamento ? `, ${snapshot.piso_departamento}` : ''

  return `${snapshot.calle} ${snapshot.numero}${extra}, ${snapshot.ciudad} (${snapshot.codigo_postal})`
}
