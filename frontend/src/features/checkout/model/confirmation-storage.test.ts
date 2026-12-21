import { beforeEach, describe, expect, it } from 'vitest'

import {
  CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
  clearConfirmationPedidoId,
  readConfirmationPedidoId,
  writeConfirmationPedidoId,
} from './confirmation-storage'

beforeEach(() => {
  sessionStorage.clear()
})

describe('checkout confirmation storage', () => {
  it('writes and reads a positive order id', () => {
    writeConfirmationPedidoId(42)

    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBe('42')
    expect(readConfirmationPedidoId()).toBe(42)
  })

  it('returns null when no order id is stored', () => {
    expect(readConfirmationPedidoId()).toBeNull()
  })

  it.each(['abc', '0', '-5', '1.5', ''])('clears invalid persisted values (%s)', (raw) => {
    sessionStorage.setItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, raw)

    expect(readConfirmationPedidoId()).toBeNull()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
  })

  it('ignores non-positive or non-integer writes', () => {
    writeConfirmationPedidoId(0)
    writeConfirmationPedidoId(-1)
    writeConfirmationPedidoId(1.5)

    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
  })

  it('clears the persisted order id', () => {
    writeConfirmationPedidoId(42)
    clearConfirmationPedidoId()

    expect(readConfirmationPedidoId()).toBeNull()
  })
})
