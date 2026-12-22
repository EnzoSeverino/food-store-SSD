import { describe, expect, it } from 'vitest'

import {
  PAYMENT_STATUS_LABELS,
  canRetryPayment,
  formatPaymentDate,
  isActivePaymentStatus,
  isTerminalPaymentStatus,
  paymentResultKind,
  paymentStatusLabel,
} from './payment-status'

describe('payment status helpers', () => {
  it('maps every canonical status to a label', () => {
    expect(PAYMENT_STATUS_LABELS).toEqual({
      pending: 'Pendiente',
      in_process: 'En proceso',
      approved: 'Aprobado',
      rejected: 'Rechazado',
      cancelled: 'Cancelado',
    })
    expect(paymentStatusLabel('pending')).toBe('Pendiente')
    expect(paymentStatusLabel('in_process')).toBe('En proceso')
    expect(paymentStatusLabel('approved')).toBe('Aprobado')
    expect(paymentStatusLabel('rejected')).toBe('Rechazado')
    expect(paymentStatusLabel('cancelled')).toBe('Cancelado')
  })

  it('identifies terminal and active statuses', () => {
    expect(isTerminalPaymentStatus('approved')).toBe(true)
    expect(isTerminalPaymentStatus('rejected')).toBe(true)
    expect(isTerminalPaymentStatus('cancelled')).toBe(true)
    expect(isTerminalPaymentStatus('pending')).toBe(false)
    expect(isTerminalPaymentStatus('in_process')).toBe(false)

    expect(isActivePaymentStatus('pending')).toBe(true)
    expect(isActivePaymentStatus('in_process')).toBe(true)
    expect(isActivePaymentStatus('approved')).toBe(false)
    expect(isActivePaymentStatus('rejected')).toBe(false)
    expect(isActivePaymentStatus('cancelled')).toBe(false)
  })

  it('maps statuses to result kinds and retry eligibility', () => {
    expect(paymentResultKind('approved')).toBe('success')
    expect(paymentResultKind('rejected')).toBe('failure')
    expect(paymentResultKind('cancelled')).toBe('failure')
    expect(paymentResultKind('pending')).toBe('pending')
    expect(paymentResultKind('in_process')).toBe('pending')

    expect(canRetryPayment('rejected')).toBe(true)
    expect(canRetryPayment('cancelled')).toBe(true)
    expect(canRetryPayment('pending')).toBe(false)
    expect(canRetryPayment('in_process')).toBe(false)
    expect(canRetryPayment('approved')).toBe(false)
  })

  it('formats payment dates and falls back for invalid values', () => {
    const valid = formatPaymentDate('2026-12-21T12:00:00Z')

    expect(valid).not.toBe('2026-12-21T12:00:00Z')
    expect(valid).not.toMatch(/Invalid/i)
    expect(formatPaymentDate('not-a-date')).toBe('not-a-date')
  })
})
