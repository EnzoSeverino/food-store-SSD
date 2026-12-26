import { describe, expect, it } from 'vitest'

import type { HistorialEstadoPedido } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'

import {
  ESTADO_LABELS,
  advanceActionFor,
  canCancel,
  currentStateFromHistory,
  nextStatusOptions,
} from './fsm'

function entry(estado_nuevo: HistorialEstadoPedido['estado_nuevo']): HistorialEstadoPedido {
  return {
    id: 1,
    pedido_id: 1,
    estado_desde: null,
    estado_nuevo,
    usuario_id: null,
    actor: 'SISTEMA',
    motivo: null,
    created_at: '2026-12-21T12:00:00Z',
  }
}

describe('order fsm model', () => {
  it('maps every state code to a Spanish label', () => {
    expect(ESTADO_LABELS).toEqual({
      PENDIENTE: 'Pendiente',
      CONFIRMADO: 'Confirmado',
      EN_PREP: 'En preparación',
      EN_CAMINO: 'En camino',
      ENTREGADO: 'Entregado',
      CANCELADO: 'Cancelado',
    })
  })

  it('derives the current state from the last history entry', () => {
    expect(currentStateFromHistory([])).toBe('PENDIENTE')
    expect(currentStateFromHistory(undefined)).toBe('PENDIENTE')
    expect(currentStateFromHistory([entry('PENDIENTE'), entry('CONFIRMADO')])).toBe('CONFIRMADO')
    expect(currentStateFromHistory([entry('CANCELADO')])).toBe('CANCELADO')
  })

  it.each<{
    estado: Parameters<typeof advanceActionFor>[0]
    roles: Role[]
    formaPago?: string
    expected: ReturnType<typeof advanceActionFor>
  }>([
    { estado: 'PENDIENTE', roles: ['PEDIDOS'], expected: null },
    { estado: 'PENDIENTE', roles: ['ADMIN'], expected: null },
    { estado: 'PENDIENTE', roles: ['PEDIDOS'], formaPago: 'MERCADOPAGO', expected: null },
    { estado: 'PENDIENTE', roles: ['ADMIN'], formaPago: 'MERCADOPAGO', expected: null },
    {
      estado: 'PENDIENTE',
      roles: ['PEDIDOS'],
      formaPago: 'EFECTIVO',
      expected: { nuevoEstado: 'CONFIRMADO', label: 'Confirmar pedido' },
    },
    {
      estado: 'PENDIENTE',
      roles: ['ADMIN'],
      formaPago: 'TRANSFERENCIA',
      expected: { nuevoEstado: 'CONFIRMADO', label: 'Confirmar pedido' },
    },
    { estado: 'PENDIENTE', roles: ['CLIENT'], formaPago: 'EFECTIVO', expected: null },
    {
      estado: 'CONFIRMADO',
      roles: ['PEDIDOS'],
      expected: { nuevoEstado: 'EN_PREP', label: 'Iniciar preparación' },
    },
    {
      estado: 'CONFIRMADO',
      roles: ['ADMIN'],
      expected: { nuevoEstado: 'EN_PREP', label: 'Iniciar preparación' },
    },
    { estado: 'CONFIRMADO', roles: ['CLIENT'], expected: null },
    {
      estado: 'EN_PREP',
      roles: ['PEDIDOS'],
      expected: { nuevoEstado: 'EN_CAMINO', label: 'Marcar en camino' },
    },
    {
      estado: 'EN_PREP',
      roles: ['ADMIN'],
      expected: { nuevoEstado: 'EN_CAMINO', label: 'Marcar en camino' },
    },
    {
      estado: 'EN_CAMINO',
      roles: ['PEDIDOS'],
      expected: { nuevoEstado: 'ENTREGADO', label: 'Marcar entregado' },
    },
    { estado: 'EN_CAMINO', roles: ['CLIENT'], expected: null },
    { estado: 'ENTREGADO', roles: ['ADMIN'], expected: null },
    { estado: 'CANCELADO', roles: ['ADMIN'], expected: null },
  ])(
    'advanceActionFor($estado, $roles, $formaPago) -> $expected',
    ({ estado, roles, formaPago, expected }) => {
      expect(advanceActionFor(estado, roles, formaPago)).toEqual(expected)
    },
  )

  it.each<{
    estado: Parameters<typeof canCancel>[0]
    roles: Role[]
    isOwner?: boolean
    expected: boolean
  }>([
    { estado: 'PENDIENTE', roles: ['PEDIDOS'], expected: true },
    { estado: 'PENDIENTE', roles: ['ADMIN'], expected: true },
    { estado: 'PENDIENTE', roles: ['CLIENT'], expected: false },
    { estado: 'PENDIENTE', roles: ['CLIENT'], isOwner: true, expected: true },
    { estado: 'CONFIRMADO', roles: ['PEDIDOS'], expected: true },
    { estado: 'CONFIRMADO', roles: ['ADMIN'], expected: true },
    { estado: 'CONFIRMADO', roles: ['CLIENT'], isOwner: true, expected: false },
    { estado: 'EN_PREP', roles: ['PEDIDOS'], expected: false },
    { estado: 'EN_PREP', roles: ['ADMIN'], expected: true },
    { estado: 'EN_PREP', roles: ['PEDIDOS', 'ADMIN'], expected: true },
    { estado: 'EN_CAMINO', roles: ['ADMIN'], expected: false },
    { estado: 'ENTREGADO', roles: ['ADMIN'], expected: false },
    { estado: 'CANCELADO', roles: ['ADMIN'], expected: false },
  ])(
    'canCancel($estado, $roles, isOwner=$isOwner) -> $expected',
    ({ estado, roles, isOwner, expected }) => {
      expect(canCancel(estado, roles, { isOwner })).toBe(expected)
    },
  )

  it('combines advance and cancel options per state, role and payment method', () => {
    expect(nextStatusOptions('PENDIENTE', ['PEDIDOS'])).toEqual(['CANCELADO'])
    expect(nextStatusOptions('PENDIENTE', ['PEDIDOS'], 'MERCADOPAGO')).toEqual(['CANCELADO'])
    expect(nextStatusOptions('PENDIENTE', ['PEDIDOS'], 'EFECTIVO')).toEqual([
      'CONFIRMADO',
      'CANCELADO',
    ])
    expect(nextStatusOptions('PENDIENTE', ['CLIENT'], 'MERCADOPAGO', { isOwner: true })).toEqual([
      'CANCELADO',
    ])
    expect(nextStatusOptions('CONFIRMADO', ['PEDIDOS'])).toEqual(['EN_PREP', 'CANCELADO'])
    expect(nextStatusOptions('EN_PREP', ['PEDIDOS'])).toEqual(['EN_CAMINO'])
    expect(nextStatusOptions('EN_PREP', ['ADMIN'])).toEqual(['EN_CAMINO', 'CANCELADO'])
    expect(nextStatusOptions('EN_CAMINO', ['ADMIN'])).toEqual(['ENTREGADO'])
    expect(nextStatusOptions('ENTREGADO', ['ADMIN'])).toEqual([])
    expect(nextStatusOptions('CANCELADO', ['ADMIN'])).toEqual([])
  })
})
