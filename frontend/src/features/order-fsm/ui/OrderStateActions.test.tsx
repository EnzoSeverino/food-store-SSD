import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, type EstadoPedidoCodigo, type PedidoEstadoResponse } from '@/shared/api'
import type { Role } from '@/shared/stores/auth-store'

import { OrderStateActions } from './OrderStateActions'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    avanzarEstado: vi.fn(),
  }
})

import { avanzarEstado } from '@/shared/api'

const mockedAvanzarEstado = vi.mocked(avanzarEstado)

function responseFor(estado: EstadoPedidoCodigo): PedidoEstadoResponse {
  return {
    id: 15,
    estado_codigo: estado,
    total: 2550,
    created_at: '2026-12-21T12:00:00Z',
    updated_at: '2026-12-21T12:05:00Z',
  }
}

function Harness({
  estadoInicial,
  roles,
  pedidoId = 15,
  formaPagoCodigo,
  isOwner,
  allowAdvance,
}: {
  estadoInicial: EstadoPedidoCodigo
  roles: Role[]
  pedidoId?: number
  formaPagoCodigo?: string
  isOwner?: boolean
  allowAdvance?: boolean
}) {
  const [estado, setEstado] = useState<EstadoPedidoCodigo>(estadoInicial)

  return (
    <div>
      <span data-testid="estado-actual">{estado}</span>
      <OrderStateActions
        pedidoId={pedidoId}
        estadoActual={estado}
        roles={roles}
        formaPagoCodigo={formaPagoCodigo}
        isOwner={isOwner}
        allowAdvance={allowAdvance}
        onSuccess={(result) => setEstado(result.estado_codigo)}
      />
    </div>
  )
}

function renderHarness(
  estadoInicial: EstadoPedidoCodigo,
  roles: Role[],
  options: { formaPagoCodigo?: string; isOwner?: boolean; allowAdvance?: boolean } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <Harness estadoInicial={estadoInicial} roles={roles} {...options} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('OrderStateActions', () => {
  it('requires confirmation before advancing and updates the state after success', async () => {
    mockedAvanzarEstado.mockResolvedValue(responseFor('EN_PREP'))
    const user = userEvent.setup()
    renderHarness('CONFIRMADO', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Iniciar preparación' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Confirmar cambio a En preparación')).toBeInTheDocument()
    expect(mockedAvanzarEstado).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'EN_PREP' }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('estado-actual')).toHaveTextContent('EN_PREP')
    expect(screen.getByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Iniciar preparación' })).not.toBeInTheDocument()
  })

  it('does not send a request when closing the advance dialog', async () => {
    const user = userEvent.setup()
    renderHarness('CONFIRMADO', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Iniciar preparación' }))
    await user.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockedAvanzarEstado).not.toHaveBeenCalled()
  })

  it('does not offer a manual confirmation action for PENDIENTE', () => {
    renderHarness('PENDIENTE', ['PEDIDOS'])

    expect(
      screen.queryByRole('button', { name: /Confirmar|Iniciar preparación/ }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
  })

  it('keeps cancel submission disabled for blank motives and sends no request', async () => {
    const user = userEvent.setup()
    renderHarness('PENDIENTE', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    const submit = screen.getByRole('button', { name: 'Confirmar cancelación' })
    expect(submit).toBeDisabled()

    await user.type(screen.getByLabelText('Motivo de cancelación'), '   ')
    expect(submit).toBeDisabled()
    expect(mockedAvanzarEstado).not.toHaveBeenCalled()
  })

  it('cancels with the trimmed motive and updates the state after success', async () => {
    mockedAvanzarEstado.mockResolvedValue(responseFor('CANCELADO'))
    const user = userEvent.setup()
    renderHarness('PENDIENTE', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await user.type(screen.getByLabelText('Motivo de cancelación'), '  Cliente desistió  ')
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, {
        nuevo_estado: 'CANCELADO',
        motivo: 'Cliente desistió',
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('estado-actual')).toHaveTextContent('CANCELADO')
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
  })

  it('shows the API error inside the dialog and keeps it open', async () => {
    mockedAvanzarEstado.mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Insufficient stock for "Milanesa": required 2, available 0.',
      }),
    )
    const user = userEvent.setup()
    renderHarness('PENDIENTE', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await user.type(screen.getByLabelText('Motivo de cancelación'), 'Sin stock')
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Insufficient stock for "Milanesa": required 2, available 0.',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTestId('estado-actual')).toHaveTextContent('PENDIENTE')
  })

  it('disables submission while the mutation is pending', async () => {
    let resolveRequest: (value: PedidoEstadoResponse) => void = () => undefined
    mockedAvanzarEstado.mockImplementation(
      () =>
        new Promise<PedidoEstadoResponse>((resolve) => {
          resolveRequest = resolve
        }),
    )
    const user = userEvent.setup()
    renderHarness('CONFIRMADO', ['PEDIDOS'])

    await user.click(screen.getByRole('button', { name: 'Iniciar preparación' }))
    const confirm = screen.getByRole('button', { name: 'Confirmar' })
    await user.click(confirm)

    await waitFor(() => expect(confirm).toBeDisabled())
    expect(confirm).toHaveAttribute('aria-busy', 'true')
    expect(mockedAvanzarEstado).toHaveBeenCalledTimes(1)

    resolveRequest(responseFor('EN_PREP'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('hides cancel for PEDIDOS in EN_PREP but offers it to ADMIN', async () => {
    const { unmount } = renderHarness('EN_PREP', ['PEDIDOS'])

    expect(screen.getByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    unmount()

    mockedAvanzarEstado.mockResolvedValue(responseFor('CANCELADO'))
    const user = userEvent.setup()
    renderHarness('EN_PREP', ['ADMIN'])

    expect(screen.getByRole('button', { name: 'Marcar en camino' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await user.type(screen.getByLabelText('Motivo de cancelación'), 'Problema en cocina')
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, {
        nuevo_estado: 'CANCELADO',
        motivo: 'Problema en cocina',
      }),
    )
  })

  it.each(['EFECTIVO', 'TRANSFERENCIA'])(
    'allows PEDIDOS to manually confirm a PENDIENTE %s order',
    async (formaPagoCodigo) => {
      mockedAvanzarEstado.mockResolvedValue(responseFor('CONFIRMADO'))
      const user = userEvent.setup()
      renderHarness('PENDIENTE', ['PEDIDOS'], { formaPagoCodigo })

      await user.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() =>
        expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, { nuevo_estado: 'CONFIRMADO' }),
      )
      await waitFor(() =>
        expect(screen.getByTestId('estado-actual')).toHaveTextContent('CONFIRMADO'),
      )
    },
  )

  it('never offers manual confirmation for a PENDIENTE MERCADOPAGO order', () => {
    renderHarness('PENDIENTE', ['ADMIN'], { formaPagoCodigo: 'MERCADOPAGO' })

    expect(screen.queryByRole('button', { name: 'Confirmar pedido' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
  })

  it('allows an owning CLIENT to cancel a PENDIENTE order with a motive', async () => {
    mockedAvanzarEstado.mockResolvedValue(responseFor('CANCELADO'))
    const user = userEvent.setup()
    renderHarness('PENDIENTE', ['CLIENT'], {
      formaPagoCodigo: 'EFECTIVO',
      isOwner: true,
      allowAdvance: false,
    })

    expect(screen.queryByRole('button', { name: 'Confirmar pedido' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar pedido' }))
    await user.type(screen.getByLabelText('Motivo de cancelación'), 'Cambié de opinión')
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }))

    await waitFor(() =>
      expect(mockedAvanzarEstado).toHaveBeenCalledWith(15, {
        nuevo_estado: 'CANCELADO',
        motivo: 'Cambié de opinión',
      }),
    )
  })
})
