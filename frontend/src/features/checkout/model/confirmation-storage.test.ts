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
  it('writes and reads a positive order id scoped to the user', () => {
    writeConfirmationPedidoId(42, 7)

    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBe(
      JSON.stringify({ pedidoId: 42, userId: 7 }),
    )
    expect(readConfirmationPedidoId(7)).toBe(42)
  })

  it('discards and clears a stored order id belonging to another user', () => {
    writeConfirmationPedidoId(42, 7)

    expect(readConfirmationPedidoId(99)).toBeNull()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
  })

  it('returns null when no order id is stored', () => {
    expect(readConfirmationPedidoId(7)).toBeNull()
  })

  it.each(['abc', '0', '-5', '1.5', '', '42', '{"pedidoId":0,"userId":7}'])(
    'clears invalid or legacy persisted values (%s)',
    (raw) => {
      sessionStorage.setItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY, raw)

      expect(readConfirmationPedidoId(7)).toBeNull()
      expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
    },
  )

  it('ignores non-positive, non-integer or missing user writes', () => {
    writeConfirmationPedidoId(0, 7)
    writeConfirmationPedidoId(-1, 7)
    writeConfirmationPedidoId(1.5, 7)
    writeConfirmationPedidoId(42, 0)

    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
  })

  it('clears the persisted order id', () => {
    writeConfirmationPedidoId(42, 7)
    clearConfirmationPedidoId()

    expect(readConfirmationPedidoId(7)).toBeNull()
  })
})
