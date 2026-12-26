import type { PagoStatus } from '@/shared/api'
import { formatDateTime } from '@/shared/lib'

export { formatDateTime as formatPaymentDate }

export const PAYMENT_STATUS_LABELS: Record<PagoStatus, string> = {
  pending: 'Pendiente',
  in_process: 'En proceso',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
}

export type PaymentResultKind = 'success' | 'failure' | 'pending'

export function paymentStatusLabel(status: PagoStatus): string {
  return PAYMENT_STATUS_LABELS[status] ?? status
}

export function isTerminalPaymentStatus(status: PagoStatus): boolean {
  return status === 'approved' || status === 'rejected' || status === 'cancelled'
}

export function isActivePaymentStatus(status: PagoStatus): boolean {
  return status === 'pending' || status === 'in_process'
}

export function paymentResultKind(status: PagoStatus): PaymentResultKind {
  if (status === 'approved') {
    return 'success'
  }
  if (status === 'rejected' || status === 'cancelled') {
    return 'failure'
  }
  return 'pending'
}

export function canRetryPayment(status: PagoStatus): boolean {
  return status === 'rejected' || status === 'cancelled'
}
